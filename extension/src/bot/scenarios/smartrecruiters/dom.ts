// SmartRecruiters ATS (jobs.smartrecruiters.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesById,
  pickProfileOptionLabel,
  profileEeoGenderValue,
  profileEeoRaceValue,
  profileOptionLabelMatchesKind,
  profileQuestionKind,
  type ProfileScreeningKind,
  isProfileQuestionLabel,
  SMARTRECRUITERS_PROFILE_COUNTRY,
  SMARTRECRUITERS_PROFILE_FIELDS,
  SMARTRECRUITERS_SECTION_FIELDS,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

/** Pierce open shadow roots starting from `root`. */
export function deepQuerySelector<T extends Element = Element>(
  root: ParentNode,
  selector: string
): T | null {
  const direct = root.querySelector<T>(selector);
  if (direct) return direct;

  if (root instanceof Element && root.shadowRoot) {
    const inOwnShadow = deepQuerySelector<T>(root.shadowRoot, selector);
    if (inOwnShadow) return inOwnShadow;
  }

  for (const el of root.querySelectorAll("*")) {
    if (el.shadowRoot) {
      const found = deepQuerySelector<T>(el.shadowRoot, selector);
      if (found) return found;
    }
  }
  return null;
}

export function deepQuerySelectorAll(root: ParentNode, selector: string): Element[] {
  const results: Element[] = [];
  const collect = (node: ParentNode) => {
    for (const el of node.querySelectorAll(selector)) {
      results.push(el);
    }
    if (node instanceof Element && node.shadowRoot) {
      collect(node.shadowRoot);
    }
    for (const el of node.querySelectorAll("*")) {
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(root);
  return results;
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

// --- scene detection --------------------------------------------------------

/** Job posting page — Apply link inside #st-apply. */
export function hasJobDescriptionApply(): boolean {
  return document.querySelector("a#st-apply") != null;
}

export function clickJobDescriptionApply(): boolean {
  const link = document.querySelector<HTMLElement>("a#st-apply");
  if (!link) return false;
  link.click();
  return true;
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  if (hasPreliminaryQuestions()) return false;
  const hasFormShell =
    document.querySelector("oc-oneclick-form") != null &&
    document.querySelector('[data-test="personal-information"]') != null;
  if (!hasFormShell) return false;

  // Multi-step flows use footer-next; single-page Easy Apply uses footer-submit.
  return formFooterButtonTest() != null;
}

/** Footer action on the Easy Apply form — Next (multi-step) or Submit (single-page). */
export function formFooterButtonTest(): "footer-next" | "footer-submit" | null {
  if (document.querySelector('oc-button[data-test="footer-next"]') != null) {
    return "footer-next";
  }
  if (document.querySelector('oc-button[data-test="footer-submit"]') != null) {
    return "footer-submit";
  }
  return null;
}

export function hasPreliminaryQuestions(): boolean {
  if (hasApplySuccess()) return false;
  return (
    document.querySelector('[data-test="screening-questions"]') != null &&
    document.querySelector('oc-button[data-test="footer-submit"]') != null
  );
}

export function hasApplySuccess(): boolean {
  if (document.querySelector('[data-test="success-page"]')) return true;
  if (document.querySelector('[data-test="success-page-confirmation"]')) return true;

  const text = bodyText();
  return (
    /application submitted/i.test(text) ||
    (/thank you/i.test(text) && /submitted successfully/i.test(text))
  );
}

/** Expired posting — disabled #st-apply button instead of an apply link. */
function hasExpiredApplyButton(): boolean {
  const apply = document.querySelector("button#st-apply");
  if (!apply) return false;

  const text = (apply.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return false;

  const isDisabled =
    (apply instanceof HTMLButtonElement && apply.disabled) ||
    apply.hasAttribute("disabled") ||
    apply.classList.contains("is-disabled");

  return (
    isDisabled &&
    (/sorry,\s*this job has expired/i.test(text) ||
      /job has expired/i.test(text) ||
      /no longer (accepting|available)/i.test(text) ||
      /(job|position|posting) (is )?closed/i.test(text))
  );
}

export function isClosedPage(): boolean {
  if (hasExpiredApplyButton()) return true;

  if (
    document.querySelector("expiring-posting") != null ||
    /\/expired(?:\?|$)/i.test(location.pathname + location.search)
  ) {
    return true;
  }

  const text = bodyText();
  return (
    /sorry,\s*this job has expired/i.test(text) ||
    /this job ad has expired/i.test(text) ||
    /job ad has expired/i.test(text) ||
    /no longer accepting applications/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available)/i.test(text) ||
    /job (ad )?(not found|no longer available|has expired)/i.test(text)
  );
}

// --- buttons ----------------------------------------------------------------

export function clickOcButton(dataTest: string): boolean {
  const host = document.querySelector<HTMLElement>(`oc-button[data-test="${CSS.escape(dataTest)}"]`);
  if (!host) return false;

  const inner = deepQuerySelector<HTMLButtonElement>(
    host,
    "button.c-spl-button, button[type='button']"
  );
  if (inner) {
    inner.click();
    return true;
  }

  host.click();
  return true;
}

export function isFooterButtonEnabled(dataTest: string): boolean {
  const host = document.querySelector(`oc-button[data-test="${CSS.escape(dataTest)}"]`);
  if (!host) return false;

  const inner = deepQuerySelector<HTMLButtonElement>(host, "button");
  if (inner) return !inner.disabled;
  return true;
}

// --- text inputs (spl-input inside oc-input) --------------------------------

function fieldHost(dataTest: string): Element | null {
  return (
    document.querySelector(`oc-input[data-test="${CSS.escape(dataTest)}"]`) ??
    document.querySelector(`[data-test="${CSS.escape(dataTest)}"]`)
  );
}

function textInputInField(dataTest: string): HTMLInputElement | null {
  const host = fieldHost(dataTest);
  if (!host) return null;
  return deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[type='text'], input[type='email']");
}

export function textFieldHasValue(dataTest: string): boolean {
  const input = textInputInField(dataTest);
  return (input?.value ?? "").trim().length > 0;
}

export function fillTextField(dataTest: string, value: string): boolean {
  if (!value.trim()) return false;
  if (textFieldHasValue(dataTest)) return true;

  const input = textInputInField(dataTest);
  if (!input) return false;

  setNativeValue(input, value.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return textFieldHasValue(dataTest);
}

// --- location autocomplete --------------------------------------------------

const MANUAL_LOCATION_COUNTRY_TEST = "manual-location-country";
const MANUAL_LOCATION_CITY_TEST = "manual-location-city";
const MANUAL_LOCATION_ZIP_TEST = "manual-location-zip-code";

function isManualLocationMode(): boolean {
  return document.querySelector(`[data-test="${MANUAL_LOCATION_COUNTRY_TEST}"]`) != null;
}

function manualLocationWrapper(): Element | null {
  return document.querySelector("oc-location-autocomplete-wrapper");
}

function manualLocationHasCityField(): boolean {
  return document.querySelector(`[data-test="${MANUAL_LOCATION_CITY_TEST}"]`) != null;
}

function manualLocationHasZipField(): boolean {
  return document.querySelector(`[data-test="${MANUAL_LOCATION_ZIP_TEST}"]`) != null;
}

function locationHost(): Element | null {
  if (isManualLocationMode()) {
    return (
      document.querySelector(`[data-test="${MANUAL_LOCATION_COUNTRY_TEST}"]`) ??
      manualLocationWrapper()
    );
  }

  return (
    document.querySelector('[data-test="location-autocomplete"]') ??
    document.querySelector('[data-test="personal-info-location"] spl-autocomplete') ??
    manualLocationWrapper()
  );
}

function locationInput(): HTMLInputElement | null {
  const host = locationHost();
  if (!host) return null;
  return deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[role='combobox']");
}

function manualLocationCountrySelected(): string {
  const wrapper = manualLocationWrapper();
  if (!wrapper) return "";

  const countryHost = autocompleteHostIn(wrapper, MANUAL_LOCATION_COUNTRY_TEST);
  if (!countryHost) return "";

  const input = autocompleteInputIn(countryHost);
  return (singleSelectSelectedLabel(countryHost) || input?.value || "").trim();
}

function manualLocationCountryHasValue(): boolean {
  return manualLocationCountrySelected().length > 0;
}

function manualLocationCountryMatchesProfile(): boolean {
  const country = manualLocationCountrySelected();
  return (
    choicesMatch(SMARTRECRUITERS_PROFILE_COUNTRY, country) ||
    /\bunited states\b/i.test(country)
  );
}

function manualLocationCityHasValue(): boolean {
  const host = document.querySelector(`[data-test="${MANUAL_LOCATION_CITY_TEST}"]`);
  if (!host) return false;

  const input = deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[type='text']");
  const fromInput = (input?.value ?? "").trim();
  if (fromInput) return true;

  return (host.getAttribute("value") ?? "").trim().length > 0;
}

function manualLocationZipHasValue(): boolean {
  const input = textInputInField(MANUAL_LOCATION_ZIP_TEST);
  return (input?.value ?? "").trim().length > 0;
}

/** Manual mode uses Country + City and/or Zip depending on the listing. */
function manualLocationSecondarySatisfied(): boolean {
  const cityPresent = manualLocationHasCityField();
  const zipPresent = manualLocationHasZipField();

  if (cityPresent && zipPresent) {
    return manualLocationCityHasValue() && manualLocationZipHasValue();
  }
  if (cityPresent) return manualLocationCityHasValue();
  if (zipPresent) return manualLocationZipHasValue();
  return true;
}

function manualLocationHasValue(): boolean {
  return manualLocationCountryHasValue() && manualLocationSecondarySatisfied();
}

export function locationHasValue(): boolean {
  if (isManualLocationMode()) return manualLocationHasValue();

  const input = locationInput();
  return (input?.value ?? "").trim().length > 0;
}

async function openAutocompleteMenu(host: Element): Promise<HTMLElement | null> {
  const input = deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[role='combobox']");
  if (!input) return null;

  input.focus();
  input.click();

  const menuId = input.getAttribute("aria-controls");
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (menuId) {
      const menu = document.getElementById(menuId);
      if (menu && menu.getAttribute("aria-hidden") !== "true") return menu;
    }

    const menu = deepQuerySelector<HTMLElement>(
      host,
      ".c-spl-dropdown-menu:not([aria-hidden='true']), [role='listbox']"
    );
    if (menu) return menu;
    await sleep(100);
  }
  return null;
}

function autocompleteOptions(host: Element): HTMLElement[] {
  const input = deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[role='combobox']");
  const menuId = input?.getAttribute("aria-controls");
  if (menuId) {
    const menu = document.getElementById(menuId);
    if (menu) {
      const opts = deepQuerySelectorAll(menu, "spl-option, spl-select-option, [role='option']").filter(
        (el): el is HTMLElement => el instanceof HTMLElement
      );
      if (opts.length > 0) return opts;
    }
  }

  return deepQuerySelectorAll(host, '[role="option"], spl-option, spl-select-option, .c-spl-dropdown-menu-item').filter(
    (el): el is HTMLElement => el instanceof HTMLElement
  );
}

function optionText(option: Element): string {
  const truncate = option.querySelector("spl-truncate[title]");
  const title = truncate?.getAttribute("title")?.trim();
  if (title) return title;

  const ariaLabel = option.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;

  return (option.textContent ?? "").replace(/\s+/g, " ").trim();
}

function selectMenuElement(host: Element): Element | null {
  const input = deepQuerySelector<HTMLInputElement>(
    host,
    "input.c-spl-multiselect-autocomplete-input, input.c-spl-input, input[role='combobox']"
  );
  const menuId = input?.getAttribute("aria-controls");
  if (menuId) {
    const menu = document.getElementById(menuId);
    if (menu) return menu;
  }
  return deepQuerySelector(host, '[role="listbox"]');
}

function selectMenuOptions(host: Element): HTMLElement[] {
  const menu = selectMenuElement(host);
  if (!menu) return [];

  const selectOpts = Array.from(menu.querySelectorAll("spl-select-option")).filter(
    (el): el is HTMLElement => el instanceof HTMLElement
  );
  if (selectOpts.length > 0) return selectOpts;

  return autocompleteOptions(host);
}

function selectOptionLabel(option: Element): string {
  return optionText(option);
}

function findMatchingSelectOption(
  options: HTMLElement[],
  value: string,
  knownLabels: string[] = []
): HTMLElement | null {
  const wanted = normalizeChoice(value);
  if (!wanted) return null;

  const tryMatch = (label: string): HTMLElement | null => {
    const target = normalizeChoice(label);
    if (!target) return null;

    const exact = options.find((o) => normalizeChoice(selectOptionLabel(o)) === target);
    if (exact) return exact;

    return (
      options.find((o) => {
        const text = normalizeChoice(selectOptionLabel(o));
        return text.includes(target) || target.includes(text);
      }) ?? null
    );
  };

  const direct = tryMatch(value);
  if (direct) return direct;

  for (const label of knownLabels) {
    const match = tryMatch(label);
    if (match) return match;
  }

  return null;
}

function clickSelectOption(option: HTMLElement): void {
  option.scrollIntoView({ block: "nearest" });
  const roleOption = deepQuerySelector<HTMLElement>(option, '[role="option"]');
  if (roleOption) {
    roleOption.click();
    return;
  }
  option.click();
}

export function isMultiselectContainer(container: Element): boolean {
  return container.querySelector("spl-multiselect-autocomplete") != null;
}

function multiselectSelectedLabels(container: Element): string[] {
  const host = container.querySelector("spl-multiselect-autocomplete");
  if (!host) return [];

  const labels: string[] = [];
  const seen = new Set<string>();

  for (const tag of deepQuerySelectorAll(host, "spl-tag")) {
    const label = tag.getAttribute("label")?.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }

  if (labels.length === 0) {
    for (const el of deepQuerySelectorAll(host, ".c-spl-tag-label")) {
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        labels.push(text);
      }
    }
  }

  return labels;
}

function singleSelectSelectedLabel(container: Element): string {
  const host = selectHostInContainer(container);
  if (!host) return "";

  const input = selectInput(container);
  const inputValue = (input?.value ?? "").trim();
  if (inputValue) return inputValue;

  const splInputValue = host.querySelector("spl-input")?.getAttribute("value")?.trim();
  if (splInputValue) return splInputValue;

  for (const option of host.querySelectorAll("spl-select-option")) {
    const selected =
      option.querySelector('spl-dropdown-item[selected], [aria-selected="true"]') != null;
    if (selected) {
      const label = selectOptionLabel(option);
      if (label) return label;
    }
  }

  const selectedValue = host.getAttribute("value")?.trim();
  if (selectedValue) {
    const opt = host.querySelector(`spl-select-option[value="${CSS.escape(selectedValue)}"]`);
    if (opt) {
      const label = selectOptionLabel(opt);
      if (label) return label;
    }
  }

  const menu = selectMenuElement(host);
  if (menu) {
    const selected = menu.querySelector('[role="option"][aria-selected="true"]');
    if (selected) return selectOptionLabel(selected);
  }

  const selected = deepQuerySelector(host, '[role="option"][aria-selected="true"]');
  if (selected) return selectOptionLabel(selected);

  return "";
}

function autocompleteHostSelectedLabel(host: Element): string {
  return singleSelectSelectedLabel(host);
}

function autocompleteHostHasValue(host: Element): boolean {
  const input = deepQuerySelector<HTMLInputElement>(
    host,
    "input.c-spl-input, input[role='combobox']"
  );
  if (input?.getAttribute("aria-invalid") === "true") return false;

  const label = autocompleteHostSelectedLabel(host);
  if (label) return true;

  const valueAttr = host.getAttribute("value")?.trim();
  return valueAttr != null && valueAttr.length > 0;
}

function profileAutocompleteHostMatches(
  host: Element,
  kind: ProfileScreeningKind
): boolean {
  if (!autocompleteHostHasValue(host)) return false;

  const label = autocompleteHostSelectedLabel(host);
  if (label && profileOptionLabelMatchesKind(label, kind)) return true;

  const valueAttr = host.getAttribute("value")?.trim();
  if (valueAttr) {
    const opt = host.querySelector(`spl-select-option[value="${CSS.escape(valueAttr)}"]`);
    if (opt) {
      const optLabel = selectOptionLabel(opt);
      if (optLabel && profileOptionLabelMatchesKind(optLabel, kind)) return true;
    }
  }

  const optionLabels = Array.from(host.querySelectorAll("spl-select-option")).map((opt) =>
    selectOptionLabel(opt)
  );
  const targetLabel = pickProfileOptionLabel(optionLabels, kind);
  if (!label || !targetLabel) return false;

  return (
    normalizeChoice(label) === normalizeChoice(targetLabel) ||
    choicesMatch(label, targetLabel)
  );
}

function selectQuestionSelectedLabels(container: Element): string[] {
  if (isMultiselectContainer(container)) {
    return multiselectSelectedLabels(container);
  }
  const single = singleSelectSelectedLabel(container);
  return single ? [single] : [];
}

async function fillManualCountrySelect(wrapper: Element, country: string): Promise<boolean> {
  const autocomplete = autocompleteHostIn(wrapper, MANUAL_LOCATION_COUNTRY_TEST);
  if (!autocomplete) return false;

  const input = autocompleteInputIn(autocomplete);
  if (!input) return false;

  const current = (singleSelectSelectedLabel(autocomplete) || input.value || "").trim();
  if (
    choicesMatch(country, current) ||
    (/\bunited states\b/i.test(current) && /\bunited states\b/i.test(country))
  ) {
    return true;
  }

  const clearBtn = deepQuerySelector<HTMLElement>(
    autocomplete,
    '[aria-label*="Clear"], .c-spl-autocomplete-close[role="button"]'
  );
  if (clearBtn) {
    clearBtn.click();
    await sleep(200);
  } else {
    setNativeValue(input, "");
    dispatchComposed(input, "input");
  }

  input.focus();
  setNativeValue(input, country);
  dispatchComposed(input, "input");

  const deadline = Date.now() + 4000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    await sleep(250);
    options = selectMenuOptions(autocomplete);
    if (options.length === 0) options = autocompleteOptions(autocomplete);
    if (options.length > 0) break;
  }

  if (options.length === 0) {
    const menu = await openAutocompleteMenu(autocomplete);
    if (menu) {
      await sleep(250);
      options = selectMenuOptions(autocomplete);
      if (options.length === 0) options = autocompleteOptions(autocomplete);
    }
  }

  const match = findMatchingSelectOption(options, country, [
    SMARTRECRUITERS_PROFILE_COUNTRY,
    "United States of America",
    "USA",
  ]);
  if (match) {
    clickSelectOption(match);
    await sleep(300);
  }

  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return manualLocationCountryMatchesProfile();
}

function fillManualCity(city: string): boolean {
  if (!city.trim()) return false;
  if (manualLocationCityHasValue()) return true;

  const host = document.querySelector(`[data-test="${MANUAL_LOCATION_CITY_TEST}"]`);
  if (!host) return false;

  const input = deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[type='text']");
  if (!input) return false;

  setNativeValue(input, city.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return manualLocationCityHasValue();
}

function fillManualZip(zipCode: string): boolean {
  if (!zipCode.trim()) return false;

  const input = textInputInField(MANUAL_LOCATION_ZIP_TEST);
  if (!input) return false;
  if ((input.value ?? "").trim() === zipCode.trim()) return true;

  return fillTextField(MANUAL_LOCATION_ZIP_TEST, zipCode);
}

function profileCityForManualLocation(value: string, profile?: BotProfileDetail): string {
  const fromProfile = profile?.city?.trim() ?? "";
  if (fromProfile) return fromProfile;

  // Autocomplete queries look like "Columbus, OH" — take the city part.
  const beforeComma = value.split(",")[0]?.trim() ?? "";
  return beforeComma || value.trim();
}

async function fillManualLocation(
  country: string,
  zipCode: string,
  city: string
): Promise<boolean> {
  const wrapper = manualLocationWrapper();
  if (!wrapper) return false;

  const countryOk = await fillManualCountrySelect(wrapper, country);
  if (!countryOk && !manualLocationCountryHasValue()) return false;

  let secondaryOk = true;
  if (manualLocationHasCityField()) {
    secondaryOk = city.trim() ? fillManualCity(city) : manualLocationCityHasValue();
  }
  if (manualLocationHasZipField()) {
    const zipOk = zipCode.trim() ? fillManualZip(zipCode) : manualLocationZipHasValue();
    secondaryOk = secondaryOk && zipOk;
  }

  return secondaryOk && manualLocationHasValue();
}

export async function fillLocation(value: string, profile?: BotProfileDetail): Promise<boolean> {
  if (isManualLocationMode()) {
    const zip = profile?.zipCode?.trim() ?? "";
    const city = profileCityForManualLocation(value, profile);
    return fillManualLocation(SMARTRECRUITERS_PROFILE_COUNTRY, zip, city);
  }

  if (!value.trim()) return false;
  if (locationHasValue()) return true;

  const host = locationHost();
  const input = locationInput();
  if (!host || !input) return false;

  input.focus();
  setNativeValue(input, value.trim());
  dispatchComposed(input, "input");

  const deadline = Date.now() + 4000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    await sleep(250);
    options = autocompleteOptions(host);
    if (options.length > 0) break;
  }

  if (options.length === 0) {
    const menu = await openAutocompleteMenu(host);
    if (menu) {
      await sleep(250);
      options = autocompleteOptions(host);
    }
  }

  const wanted = normalizeChoice(value);
  const match =
    options.find((o) => normalizeChoice(optionText(o)) === wanted) ??
    options.find((o) => {
      const text = normalizeChoice(optionText(o));
      return text.includes(wanted) || wanted.includes(text);
    }) ??
    options.find((o) => optionText(o).length > 0) ??
    null;

  if (match) {
    match.click();
    await sleep(300);
  }

  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return locationHasValue();
}

// --- phone ------------------------------------------------------------------

function phoneHost(): Element | null {
  return document.querySelector('[data-test="personal-info-phone"]');
}

function phoneInput(): HTMLInputElement | null {
  const host = phoneHost();
  if (!host) return null;
  return deepQuerySelector<HTMLInputElement>(
    host,
    "input[type='tel'], input.c-spl-input:not([aria-label='Country code'])"
  );
}

export function phoneHasValue(): boolean {
  const input = phoneInput();
  const digits = (input?.value ?? "").replace(/\D/g, "");
  return digits.length >= 10;
}

export function fillPhone(value: string): boolean {
  if (!value.trim()) return false;
  if (phoneHasValue()) return true;

  const input = phoneInput();
  if (!input) return false;

  setNativeValue(input, value.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return phoneHasValue();
}

// --- resume upload ----------------------------------------------------------

const RESUME_PREFILL_TOAST_RE =
  /prefilled\s+using\s+data\s+from\s+resume|application\s+has\s+been\s+prefilled/i;
const RESUME_PREFILL_WAIT_MS = 12000;
const RESUME_PREFILL_SETTLED_KEY = "botApply.smartrecruiters.resumePrefillSettled";

/**
 * When experience/education aren't required, prefer the form Resume section
 * (`data-test="resume-upload"`) over Easy Apply (`apply-with-resume-container`).
 */
function preferFormResumeUpload(): boolean {
  return !isExperienceRequired() && !isEducationRequired();
}

function formResumeDropzone(): Element | null {
  return (
    document.querySelector('spl-dropzone[data-test="resume-upload"]') ??
    document.querySelector('oc-resume spl-dropzone[data-test="resume-upload"]')
  );
}

function easyApplyResumeDropzone(): Element | null {
  return (
    document.querySelector(
      'oc-easy-apply oc-apply-with-resume spl-dropzone[data-test="apply-with-resume-container"]'
    ) ??
    document.querySelector('oc-easy-apply spl-dropzone[data-test="apply-with-resume-container"]') ??
    document.querySelector("oc-easy-apply oc-apply-with-resume spl-dropzone")
  );
}

/** Active resume dropzone — form section when exp/edu optional, else Easy Apply. */
function resumeDropzone(): Element | null {
  if (preferFormResumeUpload()) {
    return formResumeDropzone() ?? easyApplyResumeDropzone();
  }
  return easyApplyResumeDropzone() ?? formResumeDropzone();
}

/** Easy Apply upload triggers form prefill; form Resume section does not. */
export function resumeUploadTriggersPrefill(): boolean {
  return resumeDropzone()?.getAttribute("data-test") === "apply-with-resume-container";
}

function resumeDropzoneShadowRoot(): ShadowRoot | null {
  return resumeDropzone()?.shadowRoot ?? null;
}

function resumeFileInput(): HTMLInputElement | null {
  const root = resumeDropzoneShadowRoot();
  if (!root) return null;
  return (
    root.querySelector<HTMLInputElement>("#file-input") ??
    root.querySelector<HTMLInputElement>("input[type='file']")
  );
}

function resumeDropzoneWrapper(): Element | null {
  const root = resumeDropzoneShadowRoot();
  if (!root) return null;
  return root.querySelector(".c-spl-dropzone-wrapper, .c-spl-dropzone");
}

function resumeFilesAttr(): string {
  return resumeDropzone()?.getAttribute("files") ?? "";
}

/** Toast shown after SmartRecruiters autofills the form from the uploaded resume. */
export function resumePrefillToastVisible(): boolean {
  for (const toast of document.querySelectorAll("spl-toast")) {
    if (RESUME_PREFILL_TOAST_RE.test(toast.textContent ?? "")) return true;
  }
  return false;
}

export function resumePrefillSettled(): boolean {
  try {
    return window.sessionStorage.getItem(RESUME_PREFILL_SETTLED_KEY) === "1";
  } catch {
    return false;
  }
}

function markResumePrefillSettled(): void {
  try {
    window.sessionStorage.setItem(RESUME_PREFILL_SETTLED_KEY, "1");
  } catch {
    /* ignore */
  }
}

/**
 * After resume upload completes, wait for the prefill toast (or timeout) so we
 * only manually fill fields that remain empty.
 * No-op when uploading to the form Resume section (no Easy Apply prefill).
 */
export async function waitForResumePrefill(): Promise<boolean> {
  if (resumePrefillSettled()) return true;
  if (!resumeUploadTriggersPrefill()) {
    markResumePrefillSettled();
    return true;
  }

  const deadline = Date.now() + RESUME_PREFILL_WAIT_MS;
  let completeAt: number | null = resumeUploadComplete() ? Date.now() : null;

  while (Date.now() < deadline) {
    if (completeAt == null && resumeUploadComplete()) completeAt = Date.now();

    if (resumePrefillToastVisible()) {
      // Give the form a moment to populate after the toast appears.
      await sleep(800);
      markResumePrefillSettled();
      return true;
    }

    // Upload finished but toast never appeared — settle after a short grace period.
    if (completeAt != null && Date.now() - completeAt >= 5000) {
      markResumePrefillSettled();
      return true;
    }

    await sleep(200);
  }

  if (completeAt != null || resumePrefillToastVisible()) {
    markResumePrefillSettled();
    return true;
  }
  return false;
}

function dispatchComposed(el: Element, type: string): void {
  el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
}

function setNativeChecked(input: HTMLInputElement, checked: boolean): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set;
  if (setter) setter.call(input, checked);
  else input.checked = checked;
  dispatchComposed(input, "input");
  dispatchComposed(input, "change");
}

function syncSplCheckboxHost(host: Element, checked: boolean): void {
  host.setAttribute("value", checked ? "true" : "false");
  if (checked) host.setAttribute("checked", "");
  else host.removeAttribute("checked");
  dispatchComposed(host, "input");
  dispatchComposed(host, "change");
}

function splCheckboxHost(host: Element): Element {
  if (host.matches("spl-checkbox")) return host;
  const inner = host.querySelector("spl-checkbox");
  return inner ?? host;
}

function clickSplCheckbox(host: Element): boolean {
  const splHost = splCheckboxHost(host);
  const input = deepQuerySelector<HTMLInputElement>(splHost, "input[type='checkbox']");
  if (!input) return false;
  if (input.checked) {
    syncSplCheckboxHost(splHost, true);
    return true;
  }

  // Drop host-only state from a prior attempt that did not check the input.
  if (splHost.getAttribute("value") === "true") {
    splHost.setAttribute("value", "false");
    splHost.removeAttribute("checked");
  }

  const inputId = input.id?.trim();
  const labelByFor = inputId
    ? deepQuerySelector<HTMLElement>(splHost, `label[for="${CSS.escape(inputId)}"]`)
    : null;
  if (labelByFor) labelByFor.click();

  if (!input.checked) {
    const label = deepQuerySelector<HTMLElement>(splHost, "label.c-spl-form-field-label");
    if (label) label.click();
  }

  if (!input.checked) {
    const labelText = host.querySelector('[data-test="checkbox-label"]');
    if (labelText instanceof HTMLElement) labelText.click();
  }

  if (!input.checked) {
    const wrapper = deepQuerySelector<HTMLElement>(splHost, ".c-spl-checkbox-wrapper");
    if (wrapper) wrapper.click();
  }

  if (!input.checked) {
    input.click();
  }

  if (!input.checked) {
    (splHost as HTMLElement).click();
  }

  if (!input.checked) {
    setNativeChecked(input, true);
    input.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  }

  if (input.checked) syncSplCheckboxHost(splHost, true);
  return input.checked;
}

function setInputFiles(input: HTMLInputElement, files: FileList): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files")?.set;
  if (setter) setter.call(input, files);
  else input.files = files;
}

function clearInputFiles(input: HTMLInputElement): void {
  setInputFiles(input, new DataTransfer().files);
}

function resumeFileListHasItems(): boolean {
  const root = resumeDropzoneShadowRoot();
  if (!root) return false;
  const items = root.querySelectorAll(".c-spl-file-list li, .c-spl-file-list-item");
  return items.length > 0;
}

function resumeUploadStarted(): boolean {
  return resumeUploadPending() || resumeUploadComplete();
}

export async function attachResumeFile(dataBase64: string, filename: string): Promise<boolean> {
  if (resumeUploadComplete()) return true;
  if (resumeUploadPending()) return true;

  const dropzone = resumeDropzone();
  const input = resumeFileInput();
  if (!dropzone || !input) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    clearInputFiles(input);

    const wrapper = resumeDropzoneWrapper();
    if (wrapper) simulateFileDragDrop(wrapper, file);
    simulateFileDragDrop(dropzone, file);

    tryDropzoneHostApi(dropzone, file);

    setInputFiles(input, dt.files);
    dispatchFileInputChange(input);
    dispatchComposed(dropzone, "change");

    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (resumeUploadStarted()) return true;
      await sleep(150);
    }

    return resumeUploadStarted();
  } catch {
    return false;
  }
}

function simulateFileDragDrop(target: Element, file: File): void {
  const dt = new DataTransfer();
  dt.items.add(file);
  const init: DragEventInit = {
    bubbles: true,
    composed: true,
    cancelable: true,
    dataTransfer: dt,
  };

  for (const type of ["dragenter", "dragover", "drop"] as const) {
    target.dispatchEvent(new DragEvent(type, init));
  }
}

function dispatchFileInputChange(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
}

function tryDropzoneHostApi(dropzone: Element, file: File): boolean {
  const host = dropzone as HTMLElement & {
    addFiles?: (files: File[]) => void;
    handleFiles?: (files: FileList | File[]) => void;
  };

  if (typeof host.addFiles === "function") {
    host.addFiles([file]);
    return true;
  }
  if (typeof host.handleFiles === "function") {
    host.handleFiles([file]);
    return true;
  }
  return false;
}

/** Resume uploaded — files attr contains fileId / attachmentType RESUME. */
export function resumeUploadComplete(): boolean {
  const files = resumeFilesAttr();
  if (files && /"fileId"|"attachmentType":"RESUME"/.test(files)) return true;
  return resumeFileListHasItems();
}

/** Resume selected but still uploading (dropzone host reflects in-progress state). */
export function resumeUploadPending(): boolean {
  if (resumeUploadComplete()) return false;

  const dropzone = resumeDropzone();
  if (!dropzone) return false;

  const files = resumeFilesAttr();
  if (!files) return false;

  if (dropzone.hasAttribute("disabled")) return true;
  return /"path"/.test(files) && !/"fileId"/.test(files);
}

// --- experience / education sections ----------------------------------------

function experienceSectionRoot(): Element | null {
  return document.querySelector('oc-experience [data-test="experience"]');
}

function educationSectionRoot(): Element | null {
  return document.querySelector('oc-education [data-test="education"]');
}

function sectionHasRequiredMark(section: Element | null): boolean {
  return section?.querySelector('[data-test="section-required-mark"]') != null;
}

export function isExperienceRequired(): boolean {
  return sectionHasRequiredMark(experienceSectionRoot());
}

export function isEducationRequired(): boolean {
  return sectionHasRequiredMark(educationSectionRoot());
}

function savedExperienceEntries(): Element[] {
  const section = document.querySelector("oc-experience");
  if (!section) return [];
  return Array.from(section.querySelectorAll("oc-experience-entry")).filter(
    (entry) => !entry.querySelector('[data-test="experience-edit-form"]')
  );
}

function savedEducationEntries(): Element[] {
  const section = document.querySelector("oc-education");
  if (!section) return [];
  return Array.from(section.querySelectorAll("oc-education-entry")).filter(
    (entry) => !entry.querySelector('[data-test="education-edit-form"]')
  );
}

export function experienceSectionComplete(): boolean {
  if (!isExperienceRequired()) return true;
  return savedExperienceEntries().length > 0;
}

export function educationSectionComplete(): boolean {
  if (!isEducationRequired()) return true;
  return savedEducationEntries().length > 0;
}

function experienceEditForm(): Element | null {
  return document.querySelector('[data-test="experience-edit-form"]');
}

function educationEditForm(): Element | null {
  return document.querySelector('[data-test="education-edit-form"]');
}

async function openExperienceForm(): Promise<Element | null> {
  const existing = experienceEditForm();
  if (existing) return existing;

  if (!clickOcButton("add-experience")) return null;

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const form = experienceEditForm();
    if (form) return form;
    await sleep(100);
  }
  return null;
}

async function openEducationForm(): Promise<Element | null> {
  const existing = educationEditForm();
  if (existing) return existing;

  if (!clickOcButton("add-education")) return null;

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const form = educationEditForm();
    if (form) return form;
    await sleep(100);
  }
  return null;
}

function autocompleteHostIn(root: Element, dataTest: string): Element | null {
  return (
    root.querySelector(`spl-autocomplete[data-test="${CSS.escape(dataTest)}"]`) ??
    root.querySelector(`[data-test="${CSS.escape(dataTest)}"]`)
  );
}

function autocompleteInputIn(host: Element): HTMLInputElement | null {
  return deepQuerySelector<HTMLInputElement>(host, "input.c-spl-input, input[role='combobox']");
}

function autocompleteHasValue(host: Element): boolean {
  const input = autocompleteInputIn(host);
  return (input?.value ?? "").trim().length > 0;
}

async function fillAutocompleteInHost(host: Element, dataTest: string, value: string): Promise<boolean> {
  if (!value.trim()) return false;

  const autocomplete = autocompleteHostIn(host, dataTest);
  if (!autocomplete) return false;
  if (autocompleteHasValue(autocomplete)) return true;

  const input = autocompleteInputIn(autocomplete);
  if (!input) return false;

  input.focus();
  setNativeValue(input, value.trim());
  dispatchComposed(input, "input");

  const deadline = Date.now() + 4000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    await sleep(250);
    options = autocompleteOptions(autocomplete);
    if (options.length > 0) break;
  }

  if (options.length === 0) {
    const menu = await openAutocompleteMenu(autocomplete);
    if (menu) {
      await sleep(250);
      options = autocompleteOptions(autocomplete);
    }
  }

  const wanted = normalizeChoice(value);
  const match =
    options.find((o) => normalizeChoice(optionText(o)) === wanted) ??
    options.find((o) => {
      const text = normalizeChoice(optionText(o));
      return text.includes(wanted) || wanted.includes(text);
    }) ??
    options.find((o) => optionText(o).length > 0) ??
    null;

  if (match) {
    match.click();
    await sleep(300);
  }

  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return autocompleteHasValue(autocomplete);
}

function fillTextareaInHost(host: Element, dataTest: string, value: string): boolean {
  if (!value.trim()) return false;

  const wrapper =
    host.querySelector(`[data-test="${CSS.escape(dataTest)}"]`) ??
    host.querySelector(`oc-textarea[data-test="${CSS.escape(dataTest)}"]`);
  if (!wrapper) return false;

  const textarea = deepQuerySelector<HTMLTextAreaElement>(wrapper, "textarea.c-spl-textarea, textarea");
  if (!textarea) return false;
  if ((textarea.value ?? "").trim()) return true;

  setNativeValue(textarea, value.trim());
  textarea.dispatchEvent(new Event("blur", { bubbles: true }));
  return (textarea.value ?? "").trim().length > 0;
}

function fillDateInHost(host: Element, dataTest: string, isoDate: string): boolean {
  if (!isoDate.trim()) return false;

  const picker =
    host.querySelector(`oc-datepicker[data-test="${CSS.escape(dataTest)}"]`) ??
    host.querySelector(`[data-test="${CSS.escape(dataTest)}"]`);
  if (!picker) return false;

  const input = deepQuerySelector<HTMLInputElement>(
    picker,
    "input.c-spl-date-picker-input, input[data-input], input.flatpickr-input"
  );
  if (!input) return false;
  if ((input.value ?? "").trim()) return true;

  input.focus();
  setNativeValue(input, isoDate.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
  return (input.value ?? "").trim().length > 0;
}

function clickSectionSaveButton(dataTest: string): boolean {
  const host = document.querySelector<HTMLElement>(`oc-button[data-test="${CSS.escape(dataTest)}"]`);
  if (!host) return false;

  const inner = deepQuerySelector<HTMLButtonElement>(
    host,
    "button.c-spl-button, button[type='button']"
  );
  if (inner) {
    inner.click();
    return true;
  }

  host.click();
  return true;
}

export async function fillExperienceEntry(exp: {
  title?: string;
  company?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  descriptionLines?: string[];
  current?: boolean;
}): Promise<boolean> {
  const form = await openExperienceForm();
  if (!form) return false;

  const title = exp.title?.trim();
  if (title) {
    const ok = await fillAutocompleteInHost(form, "job-title-autocomplete", title);
    if (!ok) return false;
  }

  const company = exp.company?.trim();
  if (company) {
    await fillAutocompleteInHost(form, "company-autocomplete", company);
  }

  const location = exp.location?.trim();
  if (location) {
    const locationRoot =
      form.querySelector('[data-test="experience-form-location"]') ?? form;
    await fillAutocompleteInHost(locationRoot, "location-autocomplete", location);
  }

  const description = (exp.descriptionLines ?? []).join("\n").trim();
  if (description) {
    fillTextareaInHost(form, "experience-description", description);
  }

  const startDate = exp.startDate?.trim();
  if (startDate) {
    const ok = fillDateInHost(form, "experience-date-from", startDate);
    if (!ok) return false;
  }

  const current = exp.current === true;
  if (current) {
    await sleep(150);
    const currentHost =
      form.querySelector('oc-checkbox[data-test="experience-current"] spl-checkbox') ??
      form.querySelector('[data-test="experience-current"]');
    if (currentHost && !clickSplCheckbox(currentHost)) return false;
  } else {
    const endDate = exp.endDate?.trim();
    if (endDate) {
      const ok = fillDateInHost(form, "experience-date-to", endDate);
      if (!ok) return false;
    }
  }

  if (!clickSectionSaveButton("experience-save")) return false;

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (experienceSectionComplete()) return true;
    await sleep(150);
  }

  return experienceSectionComplete();
}

export async function fillEducationEntry(edu: {
  school?: string;
  major?: string;
  degree?: string;
  startDate?: string;
  endDate?: string;
}): Promise<boolean> {
  const form = await openEducationForm();
  if (!form) return false;

  const school = edu.school?.trim();
  if (school) {
    const ok = await fillAutocompleteInHost(form, "school-autocomplete", school);
    if (!ok) return false;
  }

  const major = edu.major?.trim() || edu.degree?.trim();
  if (major) {
    await fillAutocompleteInHost(form, "major-autocomplete", major);
  }

  const startDate = edu.startDate?.trim();
  if (startDate) {
    const ok = fillDateInHost(form, "education-date-from", startDate);
    if (!ok) return false;
  }

  const endDate = edu.endDate?.trim();
  if (endDate) {
    const ok = fillDateInHost(form, "education-date-to", endDate);
    if (!ok) return false;
  }

  if (!clickSectionSaveButton("education-save")) return false;

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (educationSectionComplete()) return true;
    await sleep(150);
  }

  return educationSectionComplete();
}

export function getRequiredSectionFieldIds(): string[] {
  const ids: string[] = [];
  if (isExperienceRequired()) ids.push(SMARTRECRUITERS_SECTION_FIELDS.experience);
  if (isEducationRequired()) ids.push(SMARTRECRUITERS_SECTION_FIELDS.education);
  return ids;
}

// --- profile fields ---------------------------------------------------------

export function fieldIsFilled(dataTest: string): boolean {
  switch (dataTest) {
    case SMARTRECRUITERS_PROFILE_FIELDS.city:
      return locationHasValue();
    case SMARTRECRUITERS_PROFILE_FIELDS.phone:
      return phoneHasValue();
    case SMARTRECRUITERS_PROFILE_FIELDS.resume:
      return resumeUploadComplete();
    case SMARTRECRUITERS_SECTION_FIELDS.experience:
      return experienceSectionComplete();
    case SMARTRECRUITERS_SECTION_FIELDS.education:
      return educationSectionComplete();
    default:
      return textFieldHasValue(dataTest);
  }
}

export async function fillProfileField(
  dataTest: string,
  value: string,
  profile?: BotProfileDetail
): Promise<boolean> {
  switch (dataTest) {
    case SMARTRECRUITERS_PROFILE_FIELDS.city:
      return fillLocation(value, profile);
    case SMARTRECRUITERS_PROFILE_FIELDS.phone:
      return fillPhone(value);
    default:
      return fillTextField(dataTest, value);
  }
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileValuesById(profile);
  for (const [id, value] of Object.entries(values)) {
    if (id === SMARTRECRUITERS_PROFILE_FIELDS.city) {
      void fillProfileField(id, value, profile);
      continue;
    }
    void fillProfileField(id, value);
  }
}

export async function fillProfileFieldsAsync(profile: BotProfileDetail): Promise<void> {
  const values = buildProfileValuesById(profile);
  for (const [id, value] of Object.entries(values)) {
    await fillProfileField(
      id,
      value,
      id === SMARTRECRUITERS_PROFILE_FIELDS.city ? profile : undefined
    );
  }
}

// --- consent ----------------------------------------------------------------

export function hasConsentSection(): boolean {
  return (
    document.querySelector('oc-consent [data-test="consent"]') != null ||
    document.querySelector('oc-checkbox[data-test="consent-box"]') != null
  );
}

function consentHost(): Element | null {
  const oc = document.querySelector('oc-checkbox[data-test="consent-box"]');
  if (oc) {
    return oc.querySelector("spl-checkbox") ?? oc;
  }

  return (
    deepQuerySelector(document, 'spl-checkbox[data-test="consent-box"]') ??
    document.querySelector('spl-checkbox#noPolicy')
  );
}

export function consentIsChecked(): boolean {
  if (!hasConsentSection()) return true;

  const host = consentHost();
  if (!host) return false;

  const splHost = splCheckboxHost(host);
  if (splHost.getAttribute("value") === "true" || splHost.hasAttribute("checked")) return true;
  if (splHost.shadowRoot?.querySelector(".c-spl-checkbox--checked")) return true;

  const input = deepQuerySelector<HTMLInputElement>(splHost, "input[type='checkbox']");
  return input?.checked === true;
}

export function checkConsent(): boolean {
  if (!hasConsentSection()) return true;
  if (consentIsChecked()) return true;

  const host = consentHost();
  if (!host) return false;

  const oc = host.closest("oc-checkbox");
  const labelText = oc?.querySelector('[data-test="consent-text"], [data-test="checkbox-label"]');
  if (labelText instanceof HTMLElement) labelText.click();

  return clickSplCheckbox(host) || consentIsChecked();
}

// --- screening question controls --------------------------------------------

export interface ScreeningQuestionEeoField {
  name: string;
  label: string;
  options: string[];
}

export interface ScreeningQuestionDef {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options: string[];
  element: Element | null;
  eeoFields?: ScreeningQuestionEeoField[];
  diversity?: boolean;
  profileKind?: ProfileScreeningKind | null;
}

function screeningProfileKind(
  label: string,
  questionType: string,
  options: string[],
  diversity: boolean
): ProfileScreeningKind | null {
  return profileQuestionKind(label, questionType, options, diversity);
}

export function screeningQuestionsForm(): Element | null {
  return document.querySelector("sr-screening-questions-form");
}

function normalizeQuestionLabel(label: string): string {
  return label
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function closestQuestionContainer(el: Element | null): Element | null {
  let node: Element | null = el;
  while (node) {
    if (node.matches('[data-test="question-container"]')) return node;
    if (node.parentElement) {
      node = node.parentElement;
      continue;
    }
    const root = node.getRootNode();
    if (root instanceof ShadowRoot) {
      node = root.host;
      continue;
    }
    break;
  }
  return null;
}

function findQuestionContainer(questionId: string, label: string): Element | null {
  const host = deepQuerySelector<Element>(
    document,
    `[id="question_${questionId}"], [name="question_${questionId}"], [id^="question_${questionId}_"], [name^="question_${questionId}_"]`
  );
  const byHost = closestQuestionContainer(host);
  if (byHost) return byHost;

  const radioNamed = deepQuerySelector<Element>(
    document,
    `spl-radio[name="question_${questionId}"], spl-radio[name^="question_${questionId}_"]`
  );
  const byRadio = closestQuestionContainer(radioNamed);
  if (byRadio) return byRadio;

  const eeoHost = deepQuerySelector<Element>(
    document,
    `sr-question-field-eeo [id^="question_${questionId}_"], sr-question-field-eeo [name^="question_${questionId}_"]`
  );
  const byEeo = closestQuestionContainer(eeoHost);
  if (byEeo) return byEeo;

  const wanted = normalizeQuestionLabel(label);
  if (!wanted) return null;

  let best: { container: Element; score: number } | null = null;
  for (const container of deepQuerySelectorAll(document, '[data-test="question-container"]')) {
    const labelEl = deepQuerySelector(container, '[slot="label-content"]');
    const text = normalizeQuestionLabel(labelEl?.textContent ?? "");
    if (!text) continue;

    let score = 0;
    if (text === wanted) score = 1_000_000 + text.length;
    else if (text.includes(wanted) || wanted.includes(text)) {
      // Prefer strongest overlap; ignore tiny accidental substrings.
      const overlap = Math.min(text.length, wanted.length);
      if (overlap < 24 && text !== wanted) continue;
      score = overlap;
    } else {
      // Long definitions often use different quotes/HTML than the rendered DOM;
      // fall back to a distinctive trailing chunk.
      const suffixLen = Math.min(80, wanted.length);
      if (suffixLen >= 40) {
        const suffix = wanted.slice(-suffixLen);
        if (text.includes(suffix) || text.endsWith(suffix.slice(-40))) {
          score = suffixLen;
        }
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { container, score };
    }
  }

  return best?.container ?? null;
}


function eeoFieldHost(container: Element, fieldName: "gender" | "ethnicity"): Element | null {
  const testId =
    fieldName === "gender" ? "question-eeo-gender-select" : "question-eeo-ethnicity-select";
  return (
    deepQuerySelector(container, `[data-test="${testId}"]`) ??
    container.querySelector(`[data-test="${testId}"]`)
  );
}

function resolveProfileQuestionContainer(question: ScreeningQuestionDef): Element | null {
  if (question.type === "eeo") {
    const eeoHost = deepQuerySelector<Element>(
      document,
      `sr-question-field-eeo [id^="question_${question.id}_"], sr-question-field-eeo [name^="question_${question.id}_"]`
    );
    const byEeo = closestQuestionContainer(eeoHost);
    if (byEeo) return byEeo;
  }

  return findQuestionContainer(question.id, question.label);
}

export function parseScreeningDefinition(): ScreeningQuestionDef[] {
  const form = screeningQuestionsForm();
  if (!form) return [];

  const raw = form.getAttribute("definition");
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as {
      questions?: Array<{
        id: string;
        type: string;
        label: string;
        required?: boolean;
        diversity?: boolean;
        fields?: Array<{
          name?: string;
          label?: string;
          required?: boolean;
          type?: string;
          values?: Array<{ label: string; fieldValue?: string }>;
          questionsFieldValues?: Array<{ label: string; fieldValue?: string }>;
        }>;
        questionsFields?: Array<{
          name?: string;
          label?: string;
          required?: boolean;
          type?: string;
          values?: Array<{ label: string; fieldValue?: string }>;
          questionsFieldValues?: Array<{ label: string; fieldValue?: string }>;
        }>;
      }>;
    };

    return (parsed.questions ?? [])
      .filter((q) => {
        if (q.type === "info" || q.type === "files") return false;
        const fields = q.fields ?? q.questionsFields ?? [];
        const field = fields[0];
        const values = field?.values ?? field?.questionsFieldValues ?? [];
        const options = values.map((v) => v.label).filter(Boolean);
        if (q.required === true) return true;
        if (q.type === "eeo") return true;
        if (isProfileQuestionLabel(q.label, q.type, options, q.diversity === true)) return true;
        return false;
      })
      .map((q) => {
        const fields = q.fields ?? q.questionsFields ?? [];
        const field = fields[0];
        const values = field?.values ?? field?.questionsFieldValues ?? [];
        const options = values.map((v) => v.label).filter(Boolean);
        const diversity = q.diversity === true;
        const profileKind = screeningProfileKind(q.label, q.type, options, diversity);

        if (q.type === "eeo") {
          return {
            id: q.id,
            type: "eeo",
            label: q.label,
            required: q.required === true || fields.some((f) => f.required === true),
            options: [],
            element: findQuestionContainer(q.id, q.label),
            eeoFields: fields.map((f) => ({
              name: f.name ?? "",
              label: f.label ?? "",
              options: (f.values ?? f.questionsFieldValues ?? [])
                .map((v) => v.label)
                .filter(Boolean),
            })),
            diversity,
            profileKind,
          };
        }

        return {
          id: q.id,
          type: q.type || field?.type || "text",
          label: q.label,
          required: true,
          options,
          element: findQuestionContainer(q.id, q.label),
          diversity,
          profileKind,
        };
      });
  } catch {
    return [];
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function choicesMatch(wanted: string, option: string): boolean {
  const w = normalizeChoice(wanted);
  const o = normalizeChoice(option);
  if (!w || !o) return false;
  if (w === o) return true;

  const shorter = w.length <= o.length ? w : o;
  const longer = w.length <= o.length ? o : w;
  if (shorter.length <= 3) {
    return new RegExp(`\\b${escapeRegExp(shorter)}\\b`).test(longer);
  }

  return longer.includes(shorter);
}

function findMatchingRadioOption(
  options: Element[],
  value: string,
  questionLabel = ""
): Element | null {
  const wanted = normalizeChoice(value);
  if (!wanted) return null;

  const exact = options.find((o) => normalizeChoice(radioOptionLabel(o)) === wanted);
  if (exact) return exact;

  const fuzzy = options.find((o) => choicesMatch(wanted, radioOptionLabel(o)));
  if (fuzzy) return fuzzy;

  const labelNorm = normalizeChoice(questionLabel);
  const context = `${labelNorm} ${wanted}`;

  if (/veteran/.test(context)) {
    if (/prefer not|decline to|choose not/.test(wanted)) {
      return options.find((o) => /prefer not/i.test(radioOptionLabel(o))) ?? null;
    }
    if (/\byes\b|^true$|^1$|i am a|am a protected/.test(wanted)) {
      return options.find((o) => normalizeChoice(radioOptionLabel(o)) === "yes") ?? null;
    }
    if (/\bno\b|not a|not protected|i am not|non.veteran|without/.test(wanted)) {
      return options.find((o) => normalizeChoice(radioOptionLabel(o)) === "no") ?? null;
    }
  }

  if (/disabilit/.test(context)) {
    if (/prefer not|decline to|choose not/.test(wanted)) {
      return options.find((o) => /prefer not/i.test(radioOptionLabel(o))) ?? null;
    }
    if (/\byes\b|have a disability|i do have/.test(wanted)) {
      return options.find((o) => normalizeChoice(radioOptionLabel(o)) === "yes") ?? null;
    }
    if (/\bno\b|do not have|don't have|without a disability/.test(wanted)) {
      return options.find((o) => normalizeChoice(radioOptionLabel(o)) === "no") ?? null;
    }
  }

  if (/\b(gender|sex)\b/.test(context) || /\b(male|female|man|woman)\b/.test(wanted)) {
    const male = options.find((o) => /\b(male|man)\b/i.test(radioOptionLabel(o)));
    if (male && /\b(male|man)\b/i.test(wanted)) return male;
    const female = options.find((o) => /\b(female|woman)\b/i.test(radioOptionLabel(o)));
    if (female && /\b(female|woman)\b/i.test(wanted)) return female;
  }

  if (/\b(white|ethnic|race|hispanic|latino)\b/.test(context) || /\bwhite\b/i.test(wanted)) {
    const white = options.find((o) => /\bwhite\b/i.test(radioOptionLabel(o)));
    if (white) return white;
  }

  return null;
}

function syncRadioGroup(container: Element, selected: Element): void {
  const group = radioGroupInContainer(container);
  if (!group) return;

  const value = selected.getAttribute("value") ?? "";
  group.setAttribute("value", value);

  for (const option of radioOptions(container)) {
    const isSelected = option === selected;
    if (isSelected) {
      option.setAttribute("checked", "");
      option.setAttribute("aria-checked", "true");
      option.setAttribute("tabindex", "0");
    } else {
      option.removeAttribute("checked");
      option.setAttribute("aria-checked", "false");
      option.setAttribute("tabindex", "-1");
    }
  }

  dispatchComposed(group, "change");
  dispatchComposed(selected, "change");
}

function clickSplRadio(container: Element, option: Element, forceClick = false): boolean {
  if (!forceClick && radioIsSelected(option)) {
    syncRadioGroup(container, option);
    return true;
  }

  const label = deepQuerySelector<HTMLElement>(option, "label.c-spl-form-field-label");
  if (label) label.click();

  if (!radioIsSelected(option)) {
    const wrapper = deepQuerySelector<HTMLElement>(option, ".c-spl-radio, .c-spl-radio__ring");
    if (wrapper) wrapper.click();
  }

  if (!radioIsSelected(option)) {
    (option as HTMLElement).click();
  }

  if (!radioIsSelected(option)) {
    const input = deepQuerySelector<HTMLInputElement>(option, "input[type='radio']");
    if (input) {
      input.click();
      input.checked = true;
      input.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    }
  }

  if (radioIsSelected(option)) {
    syncRadioGroup(container, option);
    return true;
  }

  return false;
}

function radioGroupInContainer(container: Element): Element | null {
  return (
    deepQuerySelector(container, "spl-radio-group") ??
    container.querySelector("spl-radio-group")
  );
}

function radioOptions(container: Element): Element[] {
  const root = radioGroupInContainer(container);
  if (!root) return deepQuerySelectorAll(container, "spl-radio");
  return deepQuerySelectorAll(root, "spl-radio");
}

function radioOptionLabel(option: Element): string {
  const attr = option.getAttribute("label");
  if (attr) return attr.trim();

  const slot = option.querySelector('[slot="label-content"]');
  if (slot) return (slot.textContent ?? "").replace(/\s+/g, " ").trim();

  return (
    deepQuerySelectorAll(option, "label, span")
      .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
      .find((text) => text.length > 0 && text.length < 80) ?? ""
  );
}

function radioIsSelected(option: Element): boolean {
  if (option.getAttribute("checked") != null) return true;
  if (option.getAttribute("aria-checked") === "true") return true;
  return deepQuerySelector(option, '[aria-checked="true"]') != null;
}

function selectedRadio(container: Element): Element | null {
  const group = radioGroupInContainer(container);
  const groupValue = group?.getAttribute("value");
  if (groupValue) {
    const match = radioOptions(container).find(
      (option) => option.getAttribute("value") === groupValue
    );
    if (match) return match;
  }

  return radioOptions(container).find((option) => radioIsSelected(option)) ?? null;
}

export function radioQuestionHasValue(container: Element): boolean {
  return selectedRadio(container) != null;
}

export function radioQuestionMatchesAnswer(
  container: Element,
  value: string,
  questionLabel = ""
): boolean {
  const selected = selectedRadio(container);
  if (!selected) return false;

  const selectedLabel = radioOptionLabel(selected);
  if (choicesMatch(value, selectedLabel)) return true;

  const match = findMatchingRadioOption(radioOptions(container), value, questionLabel);
  return match === selected;
}

function questionContainerLabel(container: Element): string {
  const slot = deepQuerySelector(container, '[slot="label-content"]');
  return (slot?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function fillRadioQuestion(
  container: Element,
  value: string,
  questionLabel = ""
): boolean {
  const label = questionLabel || questionContainerLabel(container);
  if (radioQuestionMatchesAnswer(container, value, label)) return true;

  const options = radioOptions(container);
  const match = findMatchingRadioOption(options, value, label);
  if (!match) return false;

  if (!clickSplRadio(container, match)) return false;
  return radioQuestionMatchesAnswer(container, value, label);
}

function findRadioOptionByLabel(container: Element, optionLabel: string): Element | null {
  const wanted = normalizeChoice(optionLabel);
  if (!wanted) return null;

  const options = radioOptions(container);
  return (
    options.find((o) => normalizeChoice(radioOptionLabel(o)) === wanted) ??
    options.find((o) => choicesMatch(optionLabel, radioOptionLabel(o))) ??
    null
  );
}

export function profileRadioQuestionMatches(
  container: Element,
  kind: ProfileScreeningKind
): boolean {
  if (!radioQuestionHasValue(container)) return false;

  const selected = selectedRadio(container);
  if (!selected) return false;

  const selectedLabel = radioOptionLabel(selected);
  const optionLabels = radioOptions(container).map((o) => radioOptionLabel(o));
  const targetLabel = pickProfileOptionLabel(optionLabels, kind);

  if (targetLabel) {
    if (
      normalizeChoice(selectedLabel) === normalizeChoice(targetLabel) ||
      choicesMatch(selectedLabel, targetLabel)
    ) {
      return true;
    }
  }

  return profileOptionLabelMatchesKind(selectedLabel, kind);
}

export function fillProfileRadioQuestion(
  container: Element,
  kind: ProfileScreeningKind
): boolean {
  const optionLabels = radioOptions(container).map((o) => radioOptionLabel(o));
  const targetLabel = pickProfileOptionLabel(optionLabels, kind);
  const match =
    findRadioOptionByLabel(container, targetLabel) ??
    radioOptions(container)[radioOptions(container).length - 1] ??
    null;
  if (!match) return false;

  if (!clickSplRadio(container, match, true)) return false;
  return profileRadioQuestionMatches(container, kind);
}

function eeoFieldHasValue(host: Element | null): boolean {
  if (!host) return true;
  return autocompleteHostHasValue(host);
}

export function eeoQuestionHasValue(container: Element): boolean {
  return (
    eeoFieldHasValue(eeoFieldHost(container, "gender")) &&
    eeoFieldHasValue(eeoFieldHost(container, "ethnicity"))
  );
}

export function eeoQuestionMatchesAnswer(
  container: Element,
  _genderValue: string,
  _ethnicityValue: string,
  _eeoFields: ScreeningQuestionEeoField[] = []
): boolean {
  const genderHost = eeoFieldHost(container, "gender");
  const ethnicityHost = eeoFieldHost(container, "ethnicity");
  const genderOk = !genderHost || profileAutocompleteHostMatches(genderHost, "gender");
  const ethnicityOk = !ethnicityHost || profileAutocompleteHostMatches(ethnicityHost, "race");
  return genderOk && ethnicityOk;
}

function eeoFallbackOption(
  options: HTMLElement[],
  fieldName: "gender" | "ethnicity"
): HTMLElement | null {
  if (options.length === 0) return null;
  if (fieldName === "gender") {
    return (
      options.find((o) => /\b(male|man)\b/i.test(selectOptionLabel(o))) ??
      options[options.length - 1]
    );
  }
  return (
    options.find((o) => /\bwhite\b/i.test(selectOptionLabel(o))) ?? options[options.length - 1]
  );
}

async function fillEeoAutocompleteField(
  host: Element,
  value: string,
  knownOptions: string[],
  fieldName: "gender" | "ethnicity"
): Promise<boolean> {
  const effective =
    value.trim() ||
    (fieldName === "gender" ? profileEeoGenderValue() : profileEeoRaceValue());
  if (selectQuestionMatchesAnswer(host, effective, knownOptions)) return true;

  if (await fillSelectQuestion(host, effective, knownOptions)) return true;

  const input = deepQuerySelector<HTMLInputElement>(
    host,
    "input.c-spl-input, input[role='combobox']"
  );
  input?.focus();
  input?.click();
  await openAutocompleteMenu(host);
  await sleep(250);

  const menuOptions = selectMenuOptions(host);
  const match = findMatchingSelectOption(menuOptions, effective, knownOptions);
  const pick = match ?? eeoFallbackOption(menuOptions, fieldName);
  if (!pick) return false;

  clickSelectOption(pick);
  await sleep(400);
  input?.dispatchEvent(new Event("blur", { bubbles: true }));
  return profileAutocompleteHostMatches(host, fieldName === "gender" ? "gender" : "race");
}

async function fillProfileAutocompleteQuestion(
  container: Element,
  kind: ProfileScreeningKind
): Promise<boolean> {
  const host = selectHostInContainer(container);
  if (!host) return false;

  if (profileAutocompleteHostMatches(host, kind)) return true;

  const input = selectInput(container);
  input?.focus();
  input?.click();
  await openAutocompleteMenu(host);
  await sleep(250);

  const menuOptions = selectMenuOptions(host);
  if (menuOptions.length === 0) return false;

  const optionLabels = menuOptions.map((o) => selectOptionLabel(o));
  const targetLabel = pickProfileOptionLabel(optionLabels, kind);
  const pick =
    findMatchingSelectOption(menuOptions, targetLabel, optionLabels) ??
    menuOptions.find((o) => profileOptionLabelMatchesKind(selectOptionLabel(o), kind)) ??
    menuOptions[menuOptions.length - 1] ??
    null;
  if (!pick) return false;

  clickSelectOption(pick);
  await sleep(400);
  input?.dispatchEvent(new Event("blur", { bubbles: true }));
  return profileAutocompleteHostMatches(host, kind);
}

export async function fillProfileEeoQuestion(
  question: ScreeningQuestionDef
): Promise<boolean> {
  const container = resolveProfileQuestionContainer(question);
  if (!container) return false;

  const gender = profileEeoGenderValue();
  const ethnicity = profileEeoRaceValue();
  const ok = await fillEeoQuestion(container, gender, ethnicity, question.eeoFields ?? []);
  if (!ok) return false;

  await sleep(150);
  return eeoQuestionMatchesAnswer(container, gender, ethnicity, question.eeoFields);
}

export async function fillProfileScreeningQuestion(
  question: ScreeningQuestionDef
): Promise<boolean> {
  const container = resolveProfileQuestionContainer(question);
  if (!container) return false;

  if (question.type === "eeo") {
    return fillProfileEeoQuestion(question);
  }

  const kind =
    question.profileKind ??
    profileQuestionKind(question.label, question.type, question.options, question.diversity === true);
  if (!kind) return false;

  if (question.type === "radio" || radioOptions(container).length > 0) {
    return fillProfileRadioQuestion(container, kind);
  }

  const host = selectHostInContainer(container);
  if (host?.matches("spl-autocomplete") || question.type === "select") {
    return fillProfileAutocompleteQuestion(container, kind);
  }

  if (kind === "gender" || kind === "race") {
    const fieldHost =
      kind === "gender" ? eeoFieldHost(container, "gender") : eeoFieldHost(container, "ethnicity");
    if (!fieldHost) return false;
    return fillEeoAutocompleteField(
      fieldHost,
      kind === "gender" ? profileEeoGenderValue() : profileEeoRaceValue(),
      question.options,
      kind === "gender" ? "gender" : "ethnicity"
    );
  }

  return false;
}

export function profileScreeningQuestionMatches(question: ScreeningQuestionDef): boolean {
  const container = resolveProfileQuestionContainer(question);
  if (!container) return false;

  if (question.type === "eeo") {
    if (!eeoQuestionHasValue(container)) return false;
    return eeoQuestionMatchesAnswer(
      container,
      profileEeoGenderValue(),
      profileEeoRaceValue(),
      question.eeoFields
    );
  }

  const kind =
    question.profileKind ??
    profileQuestionKind(question.label, question.type, question.options, question.diversity === true);
  if (!kind) return questionHasValue(question);

  if (question.type === "radio" || radioOptions(container).length > 0) {
    return profileRadioQuestionMatches(container, kind);
  }

  const host = selectHostInContainer(container);
  if (host && (host.matches("spl-autocomplete") || question.type === "select")) {
    return profileAutocompleteHostMatches(host, kind);
  }

  if (kind === "gender" || kind === "race") {
    const fieldHost =
      kind === "gender" ? eeoFieldHost(container, "gender") : eeoFieldHost(container, "ethnicity");
    return fieldHost ? profileAutocompleteHostMatches(fieldHost, kind) : false;
  }

  return questionHasValue(question);
}

export async function fillEeoQuestion(
  container: Element,
  genderValue: string,
  ethnicityValue: string,
  eeoFields: ScreeningQuestionEeoField[] = []
): Promise<boolean> {
  const genderHost = eeoFieldHost(container, "gender");
  const ethnicityHost = eeoFieldHost(container, "ethnicity");

  const genderOptions =
    eeoFields.find((f) => f.name === "gender")?.options ??
    eeoFields.find((f) => /gender/i.test(f.label))?.options ??
    [];
  const ethnicityOptions =
    eeoFields.find((f) => f.name === "ethnicity")?.options ??
    eeoFields.find((f) => /ethnic|race/i.test(f.label))?.options ??
    [];

  const genderOk = genderHost
    ? await fillEeoAutocompleteField(genderHost, genderValue, genderOptions, "gender")
    : true;
  const ethnicityOk = ethnicityHost
    ? await fillEeoAutocompleteField(ethnicityHost, ethnicityValue, ethnicityOptions, "ethnicity")
    : true;

  return genderOk && ethnicityOk;
}

function fillTextQuestion(
  container: Element | null,
  questionId: string,
  value: string,
  questionType?: string
): boolean {
  if (!value.trim()) return false;

  const root = container ?? document.body;
  if (textQuestionMatchesAnswer(root, value, questionId, questionType)) return true;

  const input = textQuestionInput(root, questionId);
  if (!input) return false;

  input.focus();
  setNativeValue(input, value.trim());
  dispatchComposed(input, "blur");

  const host = textQuestionHost(root, questionId);
  if (host) {
    host.setAttribute("value", value.trim());
    dispatchComposed(host, "change");
  }

  return textQuestionHasValue(root, questionId, questionType);
}

export function fillCheckboxQuestion(container: Element | null, questionId: string): boolean {
  const host = checkboxQuestionHost(container, questionId);
  if (!host) return false;
  if (checkboxQuestionHasValue(host, questionId)) return true;
  return clickSplCheckbox(host);
}

function textQuestionHost(container: Element | null, questionId?: string): Element | null {
  if (questionId) {
    const byId = deepQuerySelector<Element>(
      document,
      `spl-number-field[id="question_${questionId}"], spl-number-field[name="question_${questionId}"], spl-textarea[id="question_${questionId}"], spl-textarea[name="question_${questionId}"], spl-input[id="question_${questionId}"], spl-input[name="question_${questionId}"]`
    );
    if (byId) return byId;
  }

  if (!container) return null;

  return (
    deepQuerySelector(container, "spl-number-field") ??
    deepQuerySelector(container, "spl-textarea") ??
    deepQuerySelector(container, "spl-input") ??
    container.querySelector("sr-question-field-textarea") ??
    container.querySelector("sr-question-field-text") ??
    container.querySelector("sr-question-field-currency")
  );
}

function textQuestionInput(
  container: Element,
  questionId?: string
): HTMLInputElement | HTMLTextAreaElement | null {
  if (questionId) {
    const byId = deepQuerySelector<Element>(
      document,
      `#question_${questionId}, [name="question_${questionId}"]`
    );
    if (byId instanceof HTMLInputElement || byId instanceof HTMLTextAreaElement) return byId;
    if (byId) {
      const nested = deepQuerySelector<HTMLInputElement | HTMLTextAreaElement>(
        byId,
        "textarea.c-spl-textarea, textarea, input.c-spl-input, input[type='text'], input[type='number']"
      );
      if (nested) return nested;
    }
  }

  const host = textQuestionHost(container, questionId);
  if (!host) return null;

  return deepQuerySelector<HTMLInputElement | HTMLTextAreaElement>(
    host,
    "textarea.c-spl-textarea, textarea, input.c-spl-input, input[type='text'], input[type='number']"
  );
}

function isEmptyNumberValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "" || trimmed === "0";
}

export function textQuestionHasValue(
  container: Element,
  questionId?: string,
  questionType?: string
): boolean {
  const input = textQuestionInput(container, questionId);
  const value = (input?.value ?? "").trim();
  if (!value) return false;
  if (questionType === "currency" || input?.type === "number") {
    return !isEmptyNumberValue(value);
  }
  return true;
}

export function textQuestionMatchesAnswer(
  container: Element,
  value: string,
  questionId?: string,
  questionType?: string
): boolean {
  if (!textQuestionHasValue(container, questionId, questionType)) return false;
  const current = normalizeChoice(textQuestionInput(container, questionId)?.value ?? "");
  const wanted = normalizeChoice(value);
  if (current === wanted) return true;
  return current.includes(wanted) || wanted.includes(current);
}

function checkboxQuestionHost(container: Element | null, questionId?: string): Element | null {
  if (questionId) {
    const byName = deepQuerySelector<Element>(
      document,
      `spl-checkbox[name="question_${questionId}"]`
    );
    if (byName) return byName;
  }
  if (!container) return null;
  return deepQuerySelector(container, "spl-checkbox") ?? container.querySelector("spl-checkbox");
}

export function checkboxQuestionHasValue(container: Element, questionId?: string): boolean {
  const host =
    questionId != null
      ? (checkboxQuestionHost(container, questionId) ?? container)
      : container;
  const input = deepQuerySelector<HTMLInputElement>(host, "input[type='checkbox']");
  return input?.checked === true;
}

export function checkboxQuestionMatchesAnswer(
  container: Element,
  value: string,
  questionId?: string
): boolean {
  if (!checkboxQuestionHasValue(container, questionId)) return false;
  const wanted = normalizeChoice(value);
  return (
    wanted.length > 0 &&
    (["confirmed", "yes", "true", "1", "checked", "agree"].includes(wanted) || wanted.length > 2)
  );
}

export async function fillScreeningQuestion(
  question: ScreeningQuestionDef,
  value: string
): Promise<boolean> {
  if (!value.trim()) return false;
  if (questionMatchesAnswer(question, value)) return true;

  const container = findQuestionContainer(question.id, question.label);
  const answer = String(value);
  let ok = false;

  switch (question.type) {
    case "radio":
      ok = container ? fillRadioQuestion(container, answer, question.label) : false;
      break;
    case "select":
    case "multiselect":
      ok = container ? await fillSelectQuestion(container, answer, question.options) : false;
      break;
    case "text":
    case "textarea":
    case "currency":
      ok = fillTextQuestion(container, question.id, answer, question.type);
      break;
    case "checkbox":
      ok = fillCheckboxQuestion(container, question.id);
      break;
    default:
      if (container && radioOptions(container).length > 0) {
        ok = fillRadioQuestion(container, answer, question.label);
      } else if (container && selectHostInContainer(container)) {
        ok = await fillSelectQuestion(container, answer, question.options);
      } else {
        ok = fillTextQuestion(container, question.id, answer, question.type);
      }
  }

  if (!ok) return false;
  await sleep(150);
  return questionMatchesAnswer(question, value);
}

export async function fillScreeningEeoQuestion(
  question: ScreeningQuestionDef,
  genderValue: string,
  ethnicityValue: string
): Promise<boolean> {
  const container = question.element ?? findQuestionContainer(question.id, question.label);
  if (!container) return false;

  if (eeoQuestionMatchesAnswer(container, genderValue, ethnicityValue, question.eeoFields)) {
    return true;
  }

  const ok = await fillEeoQuestion(
    container,
    genderValue,
    ethnicityValue,
    question.eeoFields ?? []
  );
  if (!ok) return false;

  await sleep(150);
  return eeoQuestionMatchesAnswer(container, genderValue, ethnicityValue, question.eeoFields);
}

function selectHostInContainer(container: Element): Element | null {
  return (
    container.querySelector("spl-multiselect-autocomplete") ??
    container.querySelector("spl-autocomplete") ??
    container.querySelector("spl-select") ??
    container
  );
}

function selectInput(container: Element): HTMLInputElement | null {
  const host = selectHostInContainer(container);
  if (!host) return null;
  return deepQuerySelector<HTMLInputElement>(
    host,
    "input.c-spl-multiselect-autocomplete-input, input.c-spl-input, input[role='combobox']"
  );
}

export function selectQuestionHasValue(container: Element): boolean {
  const host = selectHostInContainer(container);
  if (host?.matches("spl-autocomplete")) {
    return autocompleteHostHasValue(host);
  }

  const labels = selectQuestionSelectedLabels(container);
  if (labels.length === 0) return false;

  if (!isMultiselectContainer(container)) {
    const input = selectInput(container);
    if (input?.getAttribute("aria-invalid") === "true") return false;
  }

  return true;
}

function selectLabelsMatchValue(
  selected: string[],
  value: string,
  knownLabels: string[] = []
): boolean {
  const wanted = normalizeChoice(value);
  if (!wanted) return false;

  if (
    selected.some(
      (label) =>
        normalizeChoice(label) === wanted ||
        normalizeChoice(label).includes(wanted) ||
        wanted.includes(normalizeChoice(label))
    )
  ) {
    return true;
  }

  for (const known of knownLabels) {
    const knownNorm = normalizeChoice(known);
    if (knownNorm !== wanted) continue;
    if (
      selected.some(
        (label) =>
          normalizeChoice(label) === knownNorm ||
          normalizeChoice(label).includes(knownNorm) ||
          knownNorm.includes(normalizeChoice(label))
      )
    ) {
      return true;
    }
  }

  return false;
}

export function selectQuestionMatchesAnswer(
  container: Element,
  value: string | string[],
  knownLabels: string[] = []
): boolean {
  if (!selectQuestionHasValue(container)) return false;

  const selected = selectQuestionSelectedLabels(container);
  const wantedValues = (Array.isArray(value) ? value : [value])
    .map((v) => String(v).trim())
    .filter(Boolean);

  if (wantedValues.length === 0) return false;

  return wantedValues.every((wanted) => selectLabelsMatchValue(selected, wanted, knownLabels));
}

export async function fillSelectQuestion(
  container: Element,
  value: string,
  knownLabels: string[] = []
): Promise<boolean> {
  if (selectQuestionMatchesAnswer(container, value, knownLabels)) return true;

  const host = selectHostInContainer(container);
  const input = selectInput(container);
  if (!host || !input) return false;

  input.focus();
  input.click();
  setNativeValue(input, value.trim());
  dispatchComposed(input, "input");
  await sleep(300);

  const deadline = Date.now() + 4000;
  let match: HTMLElement | null = null;

  while (Date.now() < deadline) {
    const options = selectMenuOptions(host);
    if (options.length > 0) {
      match = findMatchingSelectOption(options, value, knownLabels);
      if (match) break;
    }
    await sleep(100);
  }

  if (!match) {
    const menu = await openAutocompleteMenu(host);
    if (menu) {
      await sleep(200);
      match = findMatchingSelectOption(selectMenuOptions(host), value, knownLabels);
    }
  }

  if (!match) return false;

  if (
    isMultiselectContainer(container) &&
    selectLabelsMatchValue(selectQuestionSelectedLabels(container), value, knownLabels)
  ) {
    return true;
  }

  clickSelectOption(match);
  await sleep(400);
  input.dispatchEvent(new Event("blur", { bubbles: true }));

  const okDeadline = Date.now() + 2000;
  while (Date.now() < okDeadline) {
    if (selectQuestionMatchesAnswer(container, value, knownLabels)) return true;
    await sleep(100);
  }

  return selectQuestionHasValue(container);
}

function resolveQuestionContainer(question: ScreeningQuestionDef): Element | null {
  // Always re-resolve — conditional sub-questions appear only after parent answers.
  return findQuestionContainer(question.id, question.label);
}

/** True when the question's control is currently in the DOM (conditionals may be absent). */
export function isScreeningQuestionRendered(question: ScreeningQuestionDef): boolean {
  const container = resolveQuestionContainer(question);
  if (!container?.isConnected) return false;

  const style = window.getComputedStyle(container);
  if (style.display === "none" || style.visibility === "hidden") return false;

  return true;
}

export function questionHasValue(question: ScreeningQuestionDef): boolean {
  const container = resolveQuestionContainer(question);

  switch (question.type) {
    case "eeo":
      return container ? eeoQuestionHasValue(container) : false;
    case "radio":
      return container ? radioQuestionHasValue(container) : false;
    case "select":
    case "multiselect":
      return container ? selectQuestionHasValue(container) : false;
    case "text":
    case "textarea":
    case "currency":
      return textQuestionHasValue(container ?? document.body, question.id, question.type);
    case "checkbox":
      return checkboxQuestionHasValue(container ?? document.body, question.id);
    default:
      return container
        ? radioQuestionHasValue(container) ||
            selectQuestionHasValue(container) ||
            textQuestionHasValue(container, question.id, question.type) ||
            checkboxQuestionHasValue(container, question.id)
        : textQuestionHasValue(document.body, question.id, question.type);
  }
}

export function questionMatchesAnswer(
  question: ScreeningQuestionDef,
  answer: string | string[]
): boolean {
  const value = String(Array.isArray(answer) ? answer[0] : answer);
  const container = resolveQuestionContainer(question);

  switch (question.type) {
    case "eeo": {
      if (!container) return false;
      return eeoQuestionMatchesAnswer(
        container,
        profileEeoGenderValue(),
        profileEeoRaceValue(),
        question.eeoFields
      );
    }
    case "radio":
      return container ? radioQuestionMatchesAnswer(container, value, question.label) : false;
    case "select":
    case "multiselect":
      return container ? selectQuestionMatchesAnswer(container, answer, question.options) : false;
    case "text":
    case "textarea":
    case "currency":
      return textQuestionMatchesAnswer(
        container ?? document.body,
        value,
        question.id,
        question.type
      );
    case "checkbox":
      return checkboxQuestionMatchesAnswer(container ?? document.body, value, question.id);
    default:
      return container
        ? radioQuestionMatchesAnswer(container, value, question.label) ||
            selectQuestionMatchesAnswer(container, value, question.options) ||
            textQuestionMatchesAnswer(container, value, question.id, question.type) ||
            checkboxQuestionMatchesAnswer(container, value, question.id)
        : textQuestionMatchesAnswer(document.body, value, question.id, question.type);
  }
}

// --- form field presence / required -----------------------------------------

const FORM_FIELD_IDS = [
  SMARTRECRUITERS_PROFILE_FIELDS.firstName,
  SMARTRECRUITERS_PROFILE_FIELDS.lastName,
  SMARTRECRUITERS_PROFILE_FIELDS.email,
  SMARTRECRUITERS_PROFILE_FIELDS.emailConfirm,
  SMARTRECRUITERS_PROFILE_FIELDS.city,
  SMARTRECRUITERS_PROFILE_FIELDS.phone,
  SMARTRECRUITERS_PROFILE_FIELDS.resume,
  SMARTRECRUITERS_PROFILE_FIELDS.linkedin,
  SMARTRECRUITERS_PROFILE_FIELDS.facebook,
  SMARTRECRUITERS_PROFILE_FIELDS.twitter,
  SMARTRECRUITERS_PROFILE_FIELDS.website,
] as const;

function formFieldHost(dataTest: string): Element | null {
  switch (dataTest) {
    case SMARTRECRUITERS_PROFILE_FIELDS.city:
      return locationHost();
    case SMARTRECRUITERS_PROFILE_FIELDS.phone:
      return phoneHost();
    case SMARTRECRUITERS_PROFILE_FIELDS.resume:
      return resumeDropzone();
    default:
      return fieldHost(dataTest);
  }
}

function hasRequiredAsterisk(host: Element): boolean {
  for (const group of deepQuerySelectorAll(host, ".c-spl-form-field-label-required-group")) {
    for (const el of group.querySelectorAll('[aria-hidden="true"]')) {
      if ((el.textContent ?? "").includes("*")) return true;
    }
  }
  return false;
}

/** True when the field is present on the form and marked required in the DOM. */
export function isFormFieldRequired(dataTest: string): boolean {
  const host = formFieldHost(dataTest);
  if (!host) return false;

  // Easy Apply resume dropzone is often unmarked, but upload is required for prefill.
  if (dataTest === SMARTRECRUITERS_PROFILE_FIELDS.resume) {
    return true;
  }

  const customField =
    host.matches("spl-input, spl-autocomplete, spl-phone-field, spl-dropzone")
      ? host
      : host.querySelector("spl-input, spl-autocomplete, spl-phone-field, spl-dropzone");

  if (customField?.hasAttribute("required")) return true;

  const input = deepQuerySelector<HTMLInputElement | HTMLTextAreaElement>(
    host,
    "input, textarea, select"
  );
  if (input?.getAttribute("aria-required") === "true") return true;
  if (input instanceof HTMLInputElement && input.required) return true;

  return hasRequiredAsterisk(host);
}

export function isFormFieldPresent(dataTest: string): boolean {
  return formFieldHost(dataTest) != null;
}

export function getRequiredFormFieldIds(): string[] {
  return [
    ...FORM_FIELD_IDS.filter((id) => isFormFieldPresent(id) && isFormFieldRequired(id)),
    ...getRequiredSectionFieldIds(),
  ];
}

export function hasResumeSection(): boolean {
  return resumeDropzone() != null;
}
