// Workable ATS (apply.workable.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesByName,
  isProfileFieldName,
  WORKABLE_CONSENT_FIELDS,
  WORKABLE_PROFILE_FIELDS,
} from "./profileMap";

const FIELD_CONTAINER_SELECTOR = '[class*="styles__field--"]';
const REQUIRED_MARKER_SELECTOR = '[class*="33eUF"]';
/** Workable free-text / numeric inputs. */
const TEXT_INPUT_SELECTOR =
  'input[type="text"]:not([role="combobox"]), input[type="email"], input[type="tel"], input[type="number"], input[type="url"]';
const SALARY_LABEL_RE =
  /\b(salary|compensation|wage|hourly rate|pay rate|annual pay|current pay)\b/i;
const SALARY_PHRASE_RE =
  /how much|annual salary|desired salary|expected salary|current salary/i;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function hasRequiredAvatar(form: HTMLFormElement | null = getForm()): boolean {
  if (!form) return false;

  const input = form.querySelector<HTMLInputElement>('input[data-ui="avatar"]');
  if (!input) return false;

  if (input.hasAttribute("required") || input.getAttribute("aria-required") === "true") return true;

  const container =
    input.closest(FIELD_CONTAINER_SELECTOR) ?? input.closest(".styles--3IYUq");
  return (
    container?.querySelector("strong")?.textContent?.trim() === "*" ||
    container?.querySelector(REQUIRED_MARKER_SELECTOR) != null
  );
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>('form[data-ui="application-form"]');
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  if (isClosedPage()) return false;
  return getForm() != null;
}

/** Job overview — Apply now on jobs board or apply link before the form. */
export function hasJobDescriptionApply(): boolean {
  return (
    document.querySelector('button[data-ui="overview-apply-now"]') != null ||
    document.querySelector('a[data-ui="apply-button"]') != null
  );
}

/** Close Workable cookie consent dialog (Decline all). */
export function dismissCookieConsent(): boolean {
  const dialog = document.querySelector<HTMLElement>(
    '[data-ui="cookie-consent"][role="dialog"]'
  );
  if (!dialog) return false;

  const decline =
    dialog.querySelector<HTMLElement>('button[data-ui="cookie-consent-decline"]') ??
    Array.from(dialog.querySelectorAll<HTMLElement>("button")).find((btn) =>
      /decline\s*all/i.test((btn.textContent ?? "").replace(/\s+/g, " ").trim())
    );
  if (!decline) return false;

  console.log("[bot] workable dismissing cookie consent");
  decline.click();
  return true;
}

export function clickJobDescriptionApply(): boolean {
  dismissCookieConsent();
  const overview = document.querySelector<HTMLElement>('button[data-ui="overview-apply-now"]');
  if (overview) {
    overview.click();
    return true;
  }
  const link = document.querySelector<HTMLElement>('a[data-ui="apply-button"]');
  if (link) {
    link.click();
    return true;
  }
  return false;
}

/** Post-submit — /apply/?success, successful-submit panel, or success modal. */
export function isSuccessUrl(url = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!/apply\.workable\.com$/i.test(parsed.hostname)) return false;
    const path = parsed.pathname.replace(/\/$/, "");
    if (!/\/j\/[^/]+\/apply$/i.test(path)) return false;
    return /(?:^|[?&])success(?:=|$)/i.test(parsed.search);
  } catch {
    return false;
  }
}

export function hasApplySuccess(): boolean {
  if (isSuccessUrl()) return true;
  if (document.querySelector('[data-ui="successful-submit"]')) return true;
  if (document.querySelector('[data-ui="application-form-success-subtitle"]')) return true;
  if (document.querySelector(".successTitle__title--1B_V5, [class*='successTitle__title']")) {
    return true;
  }

  const text = bodyText();
  return (
    /thank you!?/i.test(text) &&
    /application has been submitted successfully/i.test(text)
  );
}

/** Closed posting — /?not_found=true, jobs-board unavailable card, or closed dialog. */
export function isClosedUrl(url = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!/apply\.workable\.com$/i.test(parsed.hostname)) return false;
    return /(?:^|[?&])not_found=true(?:&|$)/i.test(parsed.search);
  } catch {
    return /apply\.workable\.com\/[^/?#]*(?:\?[^#]*)?not_found=true/i.test(url);
  }
}

const CLOSED_JOB_TEXT =
  /this job is (no longer available|not available anymore)/i;

function hasClosedJobDialog(): boolean {
  for (const el of document.querySelectorAll(
    '[data-role="dialog-container"], dialog[open], [id$="_alert_body"]'
  )) {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (CLOSED_JOB_TEXT.test(text)) return true;
  }

  for (const dialog of document.querySelectorAll("dialog[open]")) {
    const describedBy = dialog.getAttribute("aria-describedby");
    if (describedBy) {
      const body = document.getElementById(describedBy);
      if (CLOSED_JOB_TEXT.test(body?.textContent ?? "")) return true;
    }
  }

  return false;
}

export function isClosedPage(): boolean {
  if (isClosedUrl()) return true;
  if (document.querySelector('[data-ui="job-unavailable"]')) return true;
  if (hasClosedJobDialog()) return true;

  const text = bodyText();
  return (
    CLOSED_JOB_TEXT.test(text) ||
    /no longer accepting applications/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available|not available anymore)/i.test(text) ||
    /job (not found|no longer available|not available anymore)/i.test(text) ||
    /page not found/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export function resumeInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('input[data-ui="resume"]');
}

function resumeDropzone(): Element | null {
  return resumeInput()?.closest('[data-role="dropzone"]') ?? null;
}

/** True when the form has a resume file dropzone (not just Autofill import). */
export function hasResumeField(): boolean {
  return resumeInput() != null;
}

/** Resume uploaded — filename shown with view action, no progress bar. */
export function resumeUploadComplete(): boolean {
  // No resume field on this form — nothing to upload.
  if (!hasResumeField()) return true;

  const dropzone = resumeDropzone();
  if (!dropzone) return true;

  if (dropzone.querySelector('[role="progressbar"]')) return false;

  const filename = dropzone.querySelector('[data-id="filename"]');
  const name = (filename?.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!name || /^choose file$/i.test(name)) return false;

  return dropzone.querySelector('[data-action="view"]') != null;
}

/** Resume selected but still uploading to Workable. */
export function resumeUploadPending(): boolean {
  if (!hasResumeField() || resumeUploadComplete()) return false;

  const dropzone = resumeDropzone();
  if (!dropzone) return false;

  if (dropzone.querySelector('[role="progressbar"]')) return true;

  const filename = dropzone.querySelector('[data-id="filename"]');
  const name = (filename?.textContent ?? "").replace(/\s+/g, " ").trim();
  return name.length > 0 && !dropzone.querySelector('[data-action="view"]');
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (!hasResumeField()) return true;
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

const TYPE_CHAR_DELAY_MS = 45;

function commitInputValue(input: HTMLInputElement, value: string): void {
  const proto = HTMLInputElement.prototype;
  const instanceSetter = Object.getOwnPropertyDescriptor(input, "value")?.set;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const setter =
    instanceSetter !== protoSetter && protoSetter ? protoSetter : instanceSetter ?? protoSetter;
  setter?.call(input, value);
}

/** Type into an input character-by-character (needed for react-datepicker). */
export async function typingText(input: HTMLInputElement, text: string): Promise<void> {
  input.focus();
  input.click();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  commitInputValue(input, "");
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(40);

  let built = "";
  for (const char of text) {
    built += char;
    commitInputValue(input, built);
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

export function maxLengthForElement(el: Element | null): number | undefined {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return undefined;
  const max = el.maxLength;
  if (Number.isFinite(max) && max > 0) return max;
  const attr = el.getAttribute("maxlength");
  if (!attr) return undefined;
  const n = parseInt(attr, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function maxLengthForInputByName(name: string): number | undefined {
  return maxLengthForElement(inputByName(name));
}

export function maxLengthForContainer(container: Element): number | undefined {
  const el = container.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  return maxLengthForElement(el);
}

/** Truncate text to fit HTML maxlength, preferring a word boundary when possible. */
export function clampToMaxLength(text: string, maxLength?: number): string {
  const trimmed = text.trim();
  if (maxLength == null || maxLength <= 0 || trimmed.length <= maxLength) return trimmed;
  const slice = trimmed.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace > maxLength * 0.6) return slice.slice(0, lastSpace).trimEnd();
  return slice;
}

function fieldContainer(el: Element): Element | null {
  return (
    el.closest(FIELD_CONTAINER_SELECTOR) ??
    el.closest(".styles--3IYUq") ??
    el.closest('[data-ui="section-fields"] > div')
  );
}

function hasRequiredMarker(container: Element): boolean {
  if (container.querySelector(REQUIRED_MARKER_SELECTOR)) return true;
  return container.querySelector('[required], [aria-required="true"]') != null;
}

/** All labeled field wrappers in the application form (profile, summary, screening questions). */
function formFieldContainers(form: HTMLFormElement): Element[] {
  const seen = new Set<Element>();
  const containers: Element[] = [];

  const push = (container: Element | null | undefined) => {
    if (!container || seen.has(container)) return;
    seen.add(container);
    containers.push(container);
  };

  form
    .querySelectorAll(`${FIELD_CONTAINER_SELECTOR}, [data-ui="section-fields"] > div, .styles--3IYUq`)
    .forEach((el) => push(el));

  for (const el of form.querySelectorAll(
    "textarea[name], input[name]:not([type='hidden']), select[name], fieldset[data-ui]"
  )) {
    if (el instanceof HTMLInputElement) {
      const name = el.name || el.getAttribute("data-ui") || "";
      if (isSkippableFieldName(name)) continue;
    }
    push(fieldContainer(el));
  }

  // Nested wrappers (e.g. styles__field--3JEd1 > styles__field--3IYUq) both match —
  // keep only leaf containers so each question is extracted once.
  return containers.filter(
    (container) => !containers.some((other) => other !== container && container.contains(other))
  );
}

function labelFromIds(ids: string): string {
  for (const id of ids.split(/\s+/)) {
    const labelEl = document.getElementById(id);
    const text = cleanLabelText(labelEl?.textContent ?? "");
    if (text) return text.replace(/\s*\(Optional\)\s*$/i, "").trim();
  }
  return "";
}

function questionLabelForContainer(container: Element): string {
  const headerLabel = container.querySelector<HTMLElement>('[id$="_label"]');
  if (headerLabel && !headerLabel.id.startsWith("radio_label_")) {
    const text = cleanLabelText(headerLabel.textContent ?? "");
    if (text) return text.replace(/\s*\(Optional\)\s*$/i, "").trim();
  }

  const fieldset = container.querySelector("fieldset[aria-labelledby]");
  if (fieldset) {
    const labelledBy = fieldset.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelFromIds(labelledBy);
      if (text) return text;
    }
  }

  return "";
}

function labelForField(el: Element): string {
  const container = fieldContainer(el);
  if (container) {
    const questionLabel = questionLabelForContainer(container);
    if (questionLabel) return questionLabel;
  }

  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const text = labelFromIds(labelledBy);
    if (text) return text;
  }

  const label = container?.querySelector("label");
  return cleanLabelText(label?.textContent ?? "").replace(/\s*\(Optional\)\s*$/i, "").trim();
}

function isOptionalLabel(label: string): boolean {
  return /\(optional\)$/i.test(label);
}

function isHiddenField(el: Element): boolean {
  if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) {
    // Workable keeps native radios/checkboxes in the DOM but drives UI via role="radio"/"checkbox".
    return false;
  }

  const container = fieldContainer(el);
  if (!container) return false;
  const style = window.getComputedStyle(container);
  if (style.position === "absolute" && (style.width === "1px" || style.height === "1px")) {
    return true;
  }
  return el.getAttribute("aria-hidden") === "true" || (el as HTMLElement).tabIndex === -1;
}

function isSkippableFieldName(name: string): boolean {
  return (
    name === "city" ||
    name === "postcode" ||
    name === "country" ||
    name === "cover_letter" ||
    name === "avatar"
  );
}

export function isRequiredField(el: Element): boolean {
  if (isHiddenField(el)) return false;

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const name = el.name || el.getAttribute("data-ui") || "";
    if (isSkippableFieldName(name)) return false;

    const label = labelForField(el);
    if (label && isOptionalLabel(label)) return false;

    if (el.required || el.getAttribute("aria-required") === "true") return true;

    const container = fieldContainer(el);
    if (hasRequiredMarker(container ?? el)) return true;
  }

  return false;
}

function inputByName(name: string): HTMLInputElement | HTMLTextAreaElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input[name="${CSS.escape(name)}"], input[data-ui="${CSS.escape(name)}"], textarea[name="${CSS.escape(name)}"], textarea[data-ui="${CSS.escape(name)}"]`
    ) ?? null
  );
}

export function nativeInputHasValue(name: string): boolean {
  const el = inputByName(name);
  return (el?.value ?? "").trim().length > 0;
}

export function fillTextInputByName(name: string, value: string): boolean {
  if (!value.trim()) return false;
  if (nativeInputHasValue(name)) return true;

  const el = inputByName(name);
  if (!el) return false;

  setNativeValue(el, clampToMaxLength(value, maxLengthForElement(el)));
  return nativeInputHasValue(name);
}

export type CustomQuestionControl =
  | "radio"
  | "checkbox"
  | "select"
  | "textarea"
  | "text"
  | "date"
  | "file";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
}

function dateInputInContainer(container: Element): HTMLInputElement | null {
  const native = container.querySelector<HTMLInputElement>('input[type="date"]');
  if (native) return native;

  // Prefer the typed date field — ignore month/year comboboxes inside the open calendar.
  const byPlaceholder = container.querySelector<HTMLInputElement>(
    'input[placeholder*="YYYY"]:not([role="combobox"]), input[placeholder*="yyyy"]:not([role="combobox"]), input[inputmode="tel"][name]:not([role="combobox"])'
  );
  if (byPlaceholder) return byPlaceholder;

  return container.querySelector<HTMLInputElement>(
    '.react-datepicker-wrapper input[type="text"]:not([role="combobox"])'
  );
}

export function isDatepickerContainer(container: Element): boolean {
  if (container.querySelector('input[type="date"]')) return true;
  if (
    container.querySelector(
      '.react-datepicker-wrapper, [class*="datepicker-control--"], [class*="styles__datepicker"]'
    )
  ) {
    return true;
  }
  const input = container.querySelector<HTMLInputElement>(
    'input[type="text"]:not([role="combobox"]), input[type="tel"]:not([role="combobox"])'
  );
  if (!input) return false;
  const placeholder = (input.placeholder ?? "").trim();
  return /^(mm\/dd\/yyyy|dd\/mm\/yyyy|yyyy-mm-dd|yyyy\/mm\/dd)$/i.test(placeholder);
}

export function datePlaceholderForContainer(container: Element): string {
  const el = dateInputInContainer(container);
  const placeholder = (el?.placeholder ?? "").trim();
  return placeholder || "MM/DD/YYYY";
}

/** Normalize common LLM date strings into the field placeholder format. */
export function normalizeDateForPlaceholder(value: string, placeholder: string): string {
  const raw = value.trim();
  if (!raw) return "";

  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const slashYmd = raw.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  const slashMdy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const slashDmy = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);

  let year = 0;
  let month = 0;
  let day = 0;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (slashYmd) {
    year = Number(slashYmd[1]);
    month = Number(slashYmd[2]);
    day = Number(slashYmd[3]);
  } else if (slashMdy) {
    month = Number(slashMdy[1]);
    day = Number(slashMdy[2]);
    year = Number(slashMdy[3]);
  } else if (slashDmy) {
    day = Number(slashDmy[1]);
    month = Number(slashDmy[2]);
    year = Number(slashDmy[3]);
  } else {
    return "";
  }

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const yyyy = String(year);
  const fmt = placeholder.trim().toUpperCase();

  if (fmt === "DD/MM/YYYY") return `${dd}/${mm}/${yyyy}`;
  if (fmt === "YYYY-MM-DD") return `${yyyy}-${mm}-${dd}`;
  if (fmt === "YYYY/MM/DD") return `${yyyy}/${mm}/${dd}`;
  return `${mm}/${dd}/${yyyy}`;
}

function workableComboboxInContainer(container: Element): HTMLElement | null {
  // Datepicker popups embed month/year selects; never treat those as the field control.
  if (isDatepickerContainer(container)) return null;
  return container.querySelector<HTMLElement>('[data-input-type="select"]');
}

function workableComboboxTrigger(container: Element): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[role="combobox"]');
}

function workableComboboxHiddenInput(container: Element): HTMLInputElement | null {
  const combobox = workableComboboxInContainer(container);
  const dataUi = combobox?.getAttribute("data-ui");
  if (!dataUi) return null;
  return (
    container.querySelector<HTMLInputElement>(`input[name="${CSS.escape(dataUi)}"]`) ??
    combobox?.querySelector<HTMLInputElement>(`input[name="${CSS.escape(dataUi)}"]`) ??
    null
  );
}

function workableComboboxListbox(container: Element): HTMLElement | null {
  const combobox = workableComboboxInContainer(container);
  const dataUi = combobox?.getAttribute("data-ui");
  if (dataUi) {
    const byId = document.getElementById(`input_${dataUi}_listbox`);
    if (byId) return byId;
  }

  const trigger = workableComboboxTrigger(container);
  const listId = trigger?.getAttribute("aria-controls") ?? trigger?.getAttribute("aria-owns");
  if (listId) {
    const byAria = document.getElementById(listId);
    if (byAria) return byAria;
  }

  return combobox?.querySelector<HTMLElement>('[role="listbox"]') ?? null;
}

function workableComboboxOptionLabel(option: Element): string {
  return cleanLabelText(
    option.querySelector<HTMLElement>('[data-role="option-label"]')?.textContent ??
      option.textContent ??
      ""
  );
}

function workableComboboxHasValue(container: Element): boolean {
  const hidden = workableComboboxHiddenInput(container);
  if ((hidden?.value ?? "").trim()) return true;

  const trigger = workableComboboxTrigger(container);
  const display = (trigger?.value ?? "").trim();
  return display.length > 0 && !/^select an option/i.test(display);
}

function workableComboboxHasError(container: Element): boolean {
  const combobox = workableComboboxInContainer(container);
  if (!combobox) return false;
  if (combobox.getAttribute("data-error") === "true") return true;

  const dataUi = combobox.getAttribute("data-ui");
  if (dataUi) {
    const errorEl = document.getElementById(`${dataUi}_error`);
    const msg = (errorEl?.textContent ?? "").replace(/\s+/g, " ").trim();
    if (msg.length > 0) return true;
  }

  return container.querySelector('[class*="error--3D541"]') != null;
}

function workableComboboxDisplayValue(container: Element): string {
  return (workableComboboxTrigger(container)?.value ?? "").trim();
}

function workableComboboxMatchesAnswer(container: Element, value: string): boolean {
  if (workableComboboxHasError(container)) return false;
  if (!workableComboboxHasValue(container)) return false;

  const wanted = normalizeChoice(value);
  const display = normalizeChoice(workableComboboxDisplayValue(container));
  if (!display) return false;
  if (display === wanted) return true;
  return display.includes(wanted) || wanted.includes(display);
}

function clickComboboxOption(option: Element): void {
  const clickTarget =
    option.querySelector<HTMLElement>('[data-role="option-label"]') ??
    option.querySelector<HTMLElement>('[role="presentation"]') ??
    (option instanceof HTMLElement ? option : null);
  if (!clickTarget) return;

  clickTarget.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  clickTarget.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  clickTarget.click();
}

/**
 * Close an open Workable combobox without Escape — Evergreen's apply dialog
 * treats bubbling Escape as modal dismiss.
 */
async function closeWorkableCombobox(container: Element): Promise<void> {
  const combobox = workableComboboxInContainer(container);
  const trigger = workableComboboxTrigger(container);
  if (!combobox || !trigger) return;
  if (combobox.getAttribute("data-open") !== "true") return;

  trigger.click();
  await sleep(100);
  if (combobox.getAttribute("data-open") === "true") {
    trigger.focus();
    trigger.click();
    await sleep(100);
  }
}

function detectControl(container: Element): CustomQuestionControl | null {
  // Must run before select — an open Workable datepicker injects month/year comboboxes.
  if (isDatepickerContainer(container)) return "date";
  if (workableComboboxInContainer(container)) return "select";
  if (container.querySelector('fieldset[role="radiogroup"], [role="radiogroup"]')) return "radio";
  if (
    container.querySelector('[role="group"] input[type="checkbox"]') ||
    container.querySelector('[data-ui="option"][role="checkbox"]')
  ) {
    return "checkbox";
  }
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("select")) return "select";
  if (container.querySelector("textarea")) return "textarea";
  if (questionFileInput(container)) return "file";
  if (container.querySelector(TEXT_INPUT_SELECTOR)) {
    return "text";
  }
  return null;
}

/** Custom-question file input (cover letter and other uploads — not resume/avatar). */
function questionFileInput(container: Element): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>(
    'input[type="file"]:not([data-ui="resume"]):not([data-ui="avatar"])'
  );
}

function questionFileDropzone(container: Element): Element {
  return questionFileInput(container)?.closest('[data-role="dropzone"]') ?? container;
}

function dropzoneFilename(dropzone: Element): string {
  const filename = dropzone.querySelector('[data-id="filename"]');
  return (filename?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** File uploaded — filename shown with view action, no progress bar. */
export function questionFileUploadComplete(container: Element): boolean {
  const dropzone = questionFileDropzone(container);
  if (dropzone.querySelector('[role="progressbar"]')) return false;

  const name = dropzoneFilename(dropzone);
  if (!name || /^choose file$/i.test(name)) return false;
  return dropzone.querySelector('[data-action="view"]') != null;
}

/** File selected but still uploading to Workable. */
export function questionFileUploadPending(container: Element): boolean {
  if (!questionFileInput(container) || questionFileUploadComplete(container)) return false;

  const dropzone = questionFileDropzone(container);
  if (dropzone.querySelector('[role="progressbar"]')) return true;

  const name = dropzoneFilename(dropzone);
  if (name && !/^choose file$/i.test(name)) return true;

  return (questionFileInput(container)?.files?.length ?? 0) > 0;
}

/** Attach a PDF to a custom question dropzone (cover letter, etc.). */
export function attachFileToQuestion(
  container: Element,
  dataBase64: string,
  filename: string
): boolean {
  if (questionFileUploadComplete(container) || questionFileUploadPending(container)) return true;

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

function textInputInContainer(container: Element): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>(TEXT_INPUT_SELECTOR);
}

/** Workable numeric/currency questions (Current/Expected Salary, years of experience, …). */
export function isNumericQuestion(container: Element, label: string): boolean {
  if (SALARY_LABEL_RE.test(label) || SALARY_PHRASE_RE.test(label)) return true;

  const input = textInputInContainer(container);
  if (!input) return false;
  if (input.type === "number") return true;
  const mode = (input.getAttribute("inputmode") ?? "").toLowerCase();
  if (mode === "numeric" || mode === "decimal") return true;
  // Numeric question type leaks `texts={formatConfig}` onto the <input>.
  return input.hasAttribute("texts");
}

/** Strip currency/words so Workable numeric inputs accept the value. */
export function numericFillValue(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!/\d/.test(cleaned)) return "";
  const [whole = "", ...rest] = cleaned.split(".");
  if (rest.length === 0) return whole;
  return `${whole || "0"}.${rest.join("")}`;
}

function isRequiredQuestionContainer(container: Element): boolean {
  const label = questionLabelForContainer(container);
  if (label && isOptionalLabel(label)) return false;
  return hasRequiredMarker(container);
}

function profileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  if (hasResumeField()) {
    names.push(WORKABLE_PROFILE_FIELDS.resume);
  }

  for (const name of [
    WORKABLE_PROFILE_FIELDS.firstName,
    WORKABLE_PROFILE_FIELDS.lastName,
    WORKABLE_PROFILE_FIELDS.email,
    WORKABLE_PROFILE_FIELDS.phone,
    WORKABLE_PROFILE_FIELDS.address,
  ]) {
    const el = form.querySelector(`[name="${CSS.escape(name)}"], [data-ui="${CSS.escape(name)}"]`);
    if (el && isRequiredField(el)) names.push(name);
  }

  return names;
}

function isProfileQuestionContainer(container: Element): boolean {
  if (container.closest('[data-ui="gdpr"]') || container.querySelector('[data-ui="gdpr"]')) {
    return true;
  }

  const input = container.querySelector("input, textarea, select");
  if (!input) return true;

  const name = input.getAttribute("name") || input.getAttribute("data-ui") || "";
  if (name === WORKABLE_PROFILE_FIELDS.resume) return true;
  if (isProfileFieldName(name)) return true;
  if (container.querySelector('input[data-ui="resume"], input[data-ui="avatar"]')) return true;

  return false;
}

function questionFieldName(container: Element): string | null {
  const fieldset = container.querySelector<HTMLElement>("fieldset[data-ui]");
  if (fieldset) {
    const name = fieldset.getAttribute("data-ui") ?? "";
    if (name && !isSkippableFieldName(name) && !isProfileFieldName(name)) return name;
  }

  // Checkbox groups use role="group" data-ui="QA_…", not fieldset.
  const group = container.querySelector<HTMLElement>('[role="group"][data-ui]');
  if (group) {
    const name = group.getAttribute("data-ui") ?? "";
    if (name && !isSkippableFieldName(name) && !isProfileFieldName(name)) return name;
  }

  const combobox = workableComboboxInContainer(container);
  if (combobox) {
    const name = combobox.getAttribute("data-ui") ?? "";
    if (name && !isSkippableFieldName(name) && !isProfileFieldName(name)) return name;
  }

  for (const el of container.querySelectorAll(
    'input[name], input[data-ui], textarea[name], textarea[data-ui], select[name], select[data-ui]'
  )) {
    if (
      !(el instanceof HTMLInputElement) &&
      !(el instanceof HTMLTextAreaElement) &&
      !(el instanceof HTMLSelectElement)
    ) {
      continue;
    }

    // Skip individual checkbox/radio option values (numeric ids); prefer QA_* / named fields.
    if (
      el instanceof HTMLInputElement &&
      (el.type === "checkbox" || el.type === "radio") &&
      /^\d+$/.test(el.name || "")
    ) {
      continue;
    }

    const name = el.name || el.getAttribute("data-ui") || "";
    if (!name || isSkippableFieldName(name) || isProfileFieldName(name)) continue;
    return name;
  }

  return null;
}

/** Required custom/posting questions (not standard profile or resume). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seenIds = new Set<string>();

  for (const container of formFieldContainers(form)) {
    if (isProfileQuestionContainer(container)) continue;
    if (!isRequiredQuestionContainer(container)) continue;

    const control = detectControl(container);
    if (!control) continue;

    const label = questionLabelForContainer(container);
    if (!label) continue;

    const id = questionFieldName(container) ?? label;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    questions.push({
      id,
      label,
      control,
      element: container,
    });
  }

  return questions;
}

export function gdprFieldContainer(form: HTMLFormElement): Element | null {
  const root = form.querySelector('[data-ui="gdpr"]');
  if (!root) return null;
  return root.querySelector(FIELD_CONTAINER_SELECTOR) ?? root.querySelector(".styles--3IYUq") ?? root;
}

export function gdprFieldLabel(form: HTMLFormElement): string {
  const container = gdprFieldContainer(form);
  if (!container) return "Privacy Notice consent";
  const label = container.querySelector<HTMLElement>('[id^="checkbox_label_"]');
  const text = cleanLabelText(label?.textContent ?? "");
  return text || "Privacy Notice consent";
}

export function gdprIsAccepted(): boolean {
  const form = getForm();
  if (!form?.querySelector('[data-ui="gdpr"]')) return true;

  if (form.querySelector('[data-ui="gdpr"][data-checked="true"]')) return true;

  const roleCheckbox = form.querySelector('[data-ui="gdpr"] [role="checkbox"][aria-checked="true"]');
  if (roleCheckbox) return true;

  const input = form.querySelector<HTMLInputElement>(
    '[data-ui="gdpr"] input[type="checkbox"][name="gdpr"]'
  );
  return input?.checked ?? false;
}

export function acceptGdpr(): boolean {
  if (gdprIsAccepted()) return true;

  const form = getForm();
  if (!form) return false;

  const root = form.querySelector('[data-ui="gdpr"]');
  if (!root) return true;

  const roleCheckbox = root.querySelector<HTMLElement>('[role="checkbox"]');
  if (roleCheckbox) {
    roleCheckbox.click();
    return gdprIsAccepted();
  }

  const input = root.querySelector<HTMLInputElement>('input[type="checkbox"][name="gdpr"]');
  if (input && !input.checked) input.click();
  return gdprIsAccepted();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function workableChoiceOptions(container: Element, role: "radio" | "checkbox"): Element[] {
  const explicit = Array.from(container.querySelectorAll(`[data-ui="option"][role="${role}"]`));
  if (explicit.length > 0) return explicit;

  // Newer markup: <label data-checked><div role="checkbox|radio" aria-checked>…</div><span id="…_label_X">…</span></label>
  const seen = new Set<Element>();
  const options: Element[] = [];
  for (const el of container.querySelectorAll(`[role="${role}"]`)) {
    const option = el.closest("label") ?? el;
    if (seen.has(option)) continue;
    seen.add(option);
    options.push(option);
  }
  return options;
}

function optionLabel(option: Element): string {
  const explicit = option.querySelector<HTMLElement>('[id^="radio_label_"], [id^="checkbox_label_"]');
  if (explicit) return cleanLabelText(explicit.textContent ?? "");

  const input = option.querySelector<HTMLInputElement>("input");
  if (input) {
    const id = input.id;
    const nested = id
      ? option.querySelector<HTMLElement>(`#radio_label_${CSS.escape(id)}, #checkbox_label_${CSS.escape(id)}`)
      : null;
    if (nested) return cleanLabelText(nested.textContent ?? "");
  }

  return cleanLabelText(option.textContent ?? "");
}

function nativeRadioLabel(input: HTMLInputElement): string {
  if (input.id) {
    const explicit = document.getElementById(`radio_label_${input.id}`);
    if (explicit) return cleanLabelText(explicit.textContent ?? "");
  }
  return cleanLabelText(input.closest("label")?.textContent ?? input.value);
}

function selectedNativeRadio(container: Element): HTMLInputElement | null {
  return (
    Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(
      (input) => input.checked
    ) ?? null
  );
}

function nativeRadioMatchesAnswer(container: Element, value: string): boolean {
  const selected = selectedNativeRadio(container);
  if (!selected) return false;

  const wanted = normalizeChoice(value);
  const label = normalizeChoice(nativeRadioLabel(selected));
  if (label === wanted) return true;
  if (label.includes(wanted) || wanted.includes(label)) return true;
  return normalizeChoice(selected.value) === wanted;
}

function optionMatchesChoice(option: Element, wanted: string): boolean {
  const label = normalizeChoice(optionLabel(option));
  if (!label) return false;
  if (label === wanted) return true;
  if (label.includes(wanted) || wanted.includes(label)) return true;

  const input = option.querySelector<HTMLInputElement>("input");
  if (!input) return false;
  const value = normalizeChoice(input.value);
  if (value === wanted) return true;
  if (value === "true" && (wanted === "yes" || wanted === "y")) return true;
  if (value === "false" && (wanted === "no" || wanted === "n")) return true;
  if (wanted === "true" && (label === "yes" || label === "y")) return true;
  if (wanted === "false" && (label === "no" || label === "n")) return true;
  return false;
}

function optionIsSelected(option: Element, role: "radio" | "checkbox"): boolean {
  if (option.getAttribute("aria-checked") === "true") return true;
  if (option.getAttribute("data-checked") === "true") return true;
  if (option.querySelector(`[role="${role}"][aria-checked="true"]`)) return true;
  const input = option.querySelector<HTMLInputElement>(`input[type="${role}"]`);
  return input?.checked ?? false;
}

function selectedChoiceOption(container: Element, role: "radio" | "checkbox"): Element | null {
  const options = workableChoiceOptions(container, role);
  return options.find((option) => optionIsSelected(option, role)) ?? null;
}

export function radioMatchesAnswer(container: Element, value: string): boolean {
  const selected = selectedChoiceOption(container, "radio");
  if (selected) return optionMatchesChoice(selected, normalizeChoice(value));
  return nativeRadioMatchesAnswer(container, value);
}

export function checkboxMatchesAnswer(container: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const options = workableChoiceOptions(container, "checkbox");
  return wanted.every((choice) =>
    options.some((option) => optionIsSelected(option, "checkbox") && optionMatchesChoice(option, choice))
  );
}

function radioGroupRoot(option: Element): Element {
  return (
    option.closest('fieldset[role="radiogroup"], [role="radiogroup"]') ??
    option.parentElement ??
    option
  );
}

function selectWorkableChoiceOption(option: Element, role: "radio" | "checkbox"): void {
  const input = option.querySelector<HTMLInputElement>(`input[type="${role}"]`);
  const label = input?.closest("label") ?? option.querySelector<HTMLElement>("label");
  const roleEl =
    option.getAttribute("role") === role
      ? (option as HTMLElement)
      : option.querySelector<HTMLElement>(`[role="${role}"]`);

  if (label) {
    label.click();
  } else if (roleEl) {
    roleEl.click();
  } else if (option instanceof HTMLElement) {
    option.click();
  }

  if (!optionIsSelected(option, role) && input) {
    input.click();
  }

  if (!optionIsSelected(option, role) && input) {
    if (role === "radio") {
      const group = radioGroupRoot(option);
      for (const other of group.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
        other.checked = other === input;
      }
    } else {
      input.checked = true;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

export function radioHasValue(container: Element): boolean {
  const custom = workableChoiceOptions(container, "radio");
  if (custom.some((option) => optionIsSelected(option, "radio"))) return true;

  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function checkboxGroupHasValue(container: Element): boolean {
  const custom = workableChoiceOptions(container, "checkbox");
  if (custom.some((option) => optionIsSelected(option, "checkbox"))) return true;

  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => input.checked
  );
}

export function textareaHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  return (el?.value ?? "").trim().length > 0;
}

export function textInputHasValue(container: Element): boolean {
  const el = textInputInContainer(container);
  return (el?.value ?? "").trim().length > 0;
}

export function dateInputHasValue(container: Element): boolean {
  const el = dateInputInContainer(container);
  return (el?.value ?? "").trim().length > 0;
}

function selectInContainer(container: Element): HTMLSelectElement | null {
  return container.querySelector<HTMLSelectElement>("select");
}

function selectElementHasValue(select: HTMLSelectElement): boolean {
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  const text = (selected.textContent ?? "").trim().toLowerCase();
  return selected.value !== "" && !/^select/.test(text);
}

export function questionSelectHasValue(container: Element): boolean {
  const select = selectInContainer(container);
  if (select) return selectElementHasValue(select);
  return workableComboboxHasValue(container) && !workableComboboxHasError(container);
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "select":
      return questionSelectHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    case "date":
      return dateInputHasValue(question.element);
    case "file":
      return questionFileUploadComplete(question.element);
    default:
      return textInputHasValue(question.element);
  }
}

export function customQuestionMatchesAnswer(
  question: CustomQuestion,
  answer: string | string[]
): boolean {
  switch (question.control) {
    case "radio":
      return radioMatchesAnswer(question.element, String(Array.isArray(answer) ? answer[0] : answer));
    case "checkbox":
      return checkboxMatchesAnswer(question.element, answer);
    case "select":
      if (workableComboboxInContainer(question.element)) {
        return workableComboboxMatchesAnswer(
          question.element,
          String(Array.isArray(answer) ? answer[0] : answer)
        );
      }
      return customQuestionHasValue(question);
    case "file":
      return questionFileUploadComplete(question.element);
    default:
      return customQuestionHasValue(question);
  }
}

/** True when the question still needs Q&A or a fill attempt. */
export function customQuestionNeedsFill(
  question: CustomQuestion,
  answers: Record<string, string | string[]> = {}
): boolean {
  // Prefer DOM validity. Re-opening a filled Workable combobox to "correct" a
  // mismatched stored answer (e.g. DOM N/A vs answer "No") often leaves the
  // field in an error state and keeps Submit disabled.
  if (question.control === "file" && questionFileUploadPending(question.element)) return false;
  if (customQuestionHasValue(question)) return false;

  const storedAnswer = answers[question.id] ?? answers[question.label];
  if (storedAnswer != null) {
    return !customQuestionMatchesAnswer(question, storedAnswer);
  }

  return true;
}

export function extractRadioOptions(container: Element): string[] {
  const custom = workableChoiceOptions(container, "radio");
  if (custom.length > 0) {
    return custom.map(optionLabel).filter(Boolean);
  }

  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => nativeRadioLabel(input))
    .filter(Boolean);
}

export function extractCheckboxOptions(container: Element): string[] {
  const custom = workableChoiceOptions(container, "checkbox");
  if (custom.length > 0) {
    return custom.map(optionLabel).filter(Boolean);
  }

  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => cleanLabelText(input.closest("label")?.textContent ?? input.value))
    .filter(Boolean);
}

export async function extractSelectOptions(container: Element): Promise<string[]> {
  const select = selectInContainer(container);
  if (select) {
    return Array.from(select.options)
      .filter((option) => option.value !== "" && !/^select/i.test(option.textContent ?? ""))
      .map((option) => cleanLabelText(option.textContent ?? option.value))
      .filter(Boolean);
  }

  const combobox = workableComboboxInContainer(container);
  if (!combobox) return [];

  const trigger = workableComboboxTrigger(container);
  if (!trigger) return [];

  const wasOpen = combobox.getAttribute("data-open") === "true";
  if (!wasOpen) {
    trigger.click();
    await sleep(200);
  }

  let options: string[] = [];
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const listbox = workableComboboxListbox(container);
    if (listbox) {
      options = Array.from(listbox.querySelectorAll('[role="option"]'))
        .map((option) => workableComboboxOptionLabel(option))
        .filter(Boolean);
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  if (!wasOpen && combobox.getAttribute("data-open") === "true") {
    await closeWorkableCombobox(container);
  }

  return options;
}

function fillSelectElement(select: HTMLSelectElement, value: string): boolean {
  if (selectElementHasValue(select)) return true;

  const wanted = normalizeChoice(value);
  const options = Array.from(select.options).filter(
    (option) => option.value !== "" && !/^select/i.test(option.textContent ?? "")
  );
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

export function fillRadio(container: Element, value: string): boolean {
  if (radioMatchesAnswer(container, value)) return true;

  const wanted = normalizeChoice(value);
  const options = workableChoiceOptions(container, "radio");
  if (options.length > 0) {
    const match = options.find((option) => optionMatchesChoice(option, wanted));
    if (!match) return false;
    selectWorkableChoiceOption(match, "radio");
    if (radioMatchesAnswer(container, value)) return true;

    const input = match.querySelector<HTMLInputElement>('input[type="radio"]');
    if (input) {
      input.click();
      if (radioMatchesAnswer(container, value)) return true;
    }
    return false;
  }

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(nativeRadioLabel(input)) === wanted) ??
    inputs.find((input) => {
      const text = normalizeChoice(nativeRadioLabel(input));
      return text.includes(wanted) || wanted.includes(text);
    });

  if (!match) return false;
  const option = match.closest('[data-ui="option"][role="radio"]');
  if (option) selectWorkableChoiceOption(option, "radio");
  else {
    const wrapper = match.closest<HTMLElement>('[role="radio"]');
    const label = match.closest("label");
    if (wrapper) wrapper.click();
    else if (label) label.click();
    else if (!match.checked) match.click();
  }
  return radioMatchesAnswer(container, value);
}

export function fillCheckboxGroup(container: Element, value: string | string[]): boolean {
  if (checkboxMatchesAnswer(container, value)) return true;

  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const options = workableChoiceOptions(container, "checkbox");
  if (options.length > 0) {
    for (const choice of wanted) {
      const match = options.find((option) => optionMatchesChoice(option, choice));
      if (match && !optionIsSelected(match, "checkbox")) selectWorkableChoiceOption(match, "checkbox");
    }
    return checkboxMatchesAnswer(container, value);
  }

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value) === choice) ??
      inputs.find((input) => {
        const text = normalizeChoice(input.closest("label")?.textContent ?? input.value);
        return text.includes(choice) || choice.includes(text);
      });
    if (match && !match.checked) {
      const option = match.closest('[data-ui="option"][role="checkbox"]');
      if (option) selectWorkableChoiceOption(option, "checkbox");
      else match.click();
    }
  }

  return checkboxMatchesAnswer(container, value);
}

export function fillTextarea(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textareaHasValue(container)) return true;

  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!el) return false;

  setNativeValue(el, clampToMaxLength(value, maxLengthForElement(el)));
  return textareaHasValue(container);
}

export function fillTextInput(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textInputHasValue(container)) return true;

  const el = textInputInContainer(container);
  if (!el) return false;

  setNativeValue(el, clampToMaxLength(value, maxLengthForElement(el)));
  return textInputHasValue(container);
}

/** Fill Workable numeric/currency inputs; setNativeValue often fails on the formatted control. */
export async function fillNumericInput(container: Element, value: string): Promise<boolean> {
  const amount = numericFillValue(value);
  if (!amount) return false;

  const el = textInputInContainer(container);
  if (!el) return false;
  // Overwrite leftover N/A / non-numeric text; skip only when a number is already present.
  if (numericFillValue(el.value)) return true;

  await typingText(el, amount);
  if (numericFillValue(el.value)) return true;

  // Some Workable currency widgets store thousands separators in the value.
  const withCommas = amount.includes(".")
    ? amount
    : amount.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (withCommas !== amount) {
    await typingText(el, withCommas);
  }
  return numericFillValue(el.value).length > 0;
}

async function dismissDatepickerPopup(container: Element): Promise<void> {
  // Prefer confirming the selected day — closes calendar without Escape (which dismisses the apply modal).
  const selected =
    container.querySelector<HTMLElement>(".react-datepicker__day--selected") ??
    document.querySelector<HTMLElement>(
      '.react-datepicker-popper .react-datepicker__day--selected, dialog.styles__dropdown--iHQJO .react-datepicker__day--selected'
    );
  if (selected) {
    selected.click();
    await sleep(120);
  }

  const el = dateInputInContainer(container);
  el?.blur();
  await sleep(60);
}

export async function fillDateInput(container: Element, value: string): Promise<boolean> {
  if (!value.trim()) return false;
  if (dateInputHasValue(container)) {
    await dismissDatepickerPopup(container);
    return true;
  }

  const el = dateInputInContainer(container);
  if (!el) return false;

  const placeholder = datePlaceholderForContainer(container);
  const formatted = normalizeDateForPlaceholder(value, placeholder);
  if (!formatted) return false;

  if (el.type === "date") {
    const iso = normalizeDateForPlaceholder(formatted, "YYYY-MM-DD");
    setNativeValue(el, iso);
    return dateInputHasValue(container);
  }

  await typingText(el, formatted);
  await sleep(100);
  await dismissDatepickerPopup(container);

  return dateInputHasValue(container);
}

async function fillWorkableCombobox(container: Element, value: string): Promise<boolean> {
  if (workableComboboxMatchesAnswer(container, value)) return true;
  // Already selected (e.g. N/A) — don't reopen; matches native <select> fill.
  if (questionSelectHasValue(container)) return true;

  const combobox = workableComboboxInContainer(container);
  const trigger = workableComboboxTrigger(container);
  if (!combobox || !trigger) return false;

  if (combobox.getAttribute("data-open") !== "true") {
    trigger.focus();
    trigger.click();
    await sleep(250);
  }

  const wanted = normalizeChoice(value);
  let match: Element | null = null;
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const listbox = workableComboboxListbox(container);
    if (listbox) {
      const options = Array.from(listbox.querySelectorAll('[role="option"]'));
      if (options.length > 0) {
        match =
          options.find((option) => normalizeChoice(workableComboboxOptionLabel(option)) === wanted) ??
          options.find((option) => {
            const label = normalizeChoice(workableComboboxOptionLabel(option));
            return label.includes(wanted) || wanted.includes(label);
          }) ??
          null;
        if (match) break;
      }
    }
    await sleep(100);
  }

  if (!match) return false;

  clickComboboxOption(match);
  await sleep(300);

  if (!workableComboboxMatchesAnswer(container, value)) {
    if (match instanceof HTMLElement) match.click();
    await sleep(300);
  }

  if (combobox.getAttribute("data-open") === "true") {
    await closeWorkableCombobox(container);
  }

  return workableComboboxMatchesAnswer(container, value);
}

export async function fillSelect(container: Element, value: string): Promise<boolean> {
  const select = selectInContainer(container);
  if (select) return fillSelectElement(select, value);
  return fillWorkableCombobox(container, value);
}

export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  return profileFieldNames(form);
}

export function fieldIsFilledByName(name: string): boolean {
  if (name === WORKABLE_CONSENT_FIELDS.gdpr) return gdprIsAccepted();
  if (name === WORKABLE_PROFILE_FIELDS.resume) return resumeUploadComplete();
  return nativeInputHasValue(name);
}

/** Form submit — prefer the in-form button (not overview `a[data-ui=apply-button]`). */
function submitButton(): HTMLButtonElement | null {
  const form = getForm();
  return (
    form?.querySelector<HTMLButtonElement>('button[data-ui="apply-button"]') ??
    form?.querySelector<HTMLButtonElement>('button[type="submit"]') ??
    document.querySelector<HTMLButtonElement>('button[data-ui="application-form-submit"]') ??
    document.querySelector<HTMLButtonElement>('button[data-ui="apply-button"]')
  );
}

export function isSubmitButtonEnabled(): boolean {
  const btn = submitButton();
  return btn != null && !btn.disabled;
}

/** True after the apply button has been clicked — label becomes "Submitting…". */
export function isSubmitPending(): boolean {
  const btn = submitButton();
  if (!btn) return false;
  const text = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
  return /submitting/i.test(text);
}

export function clickSubmit(): boolean {
  const btn = submitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

// --- Cloudflare Turnstile --------------------------------------------------
// Widget lives in a closed shadow root under `#turnstile-container-{id}`, so
// the iframe is not queryable. Click by container coordinates via CDP.

const TURNSTILE_WIDGET_MIN_WIDTH = 200;
const TURNSTILE_WIDGET_MIN_HEIGHT = 50;

export function getTurnstileContainer(): HTMLElement | null {
  const byId = document.querySelector<HTMLElement>('[id^="turnstile-container"]');
  if (byId) return byId;

  const response = document.querySelector<HTMLInputElement>(
    'input[name="cf-turnstile-response"], textarea[name="cf-turnstile-response"]'
  );
  if (response?.parentElement) return response.parentElement;

  return document.querySelector<HTMLIFrameElement>(
    'iframe[src*="challenges.cloudflare.com"], iframe[title*="Cloudflare security challenge" i]'
  );
}

/** Innermost sized host — the closed-shadow wrapper around the 300×65 widget. */
function turnstileClickHost(): HTMLElement | null {
  const container = getTurnstileContainer();
  if (!container) return null;

  let host: HTMLElement = container;
  let current: Element | null = container;
  while (current instanceof HTMLElement && current.childElementCount === 1) {
    const child: Element | null = current.firstElementChild;
    if (!(child instanceof HTMLElement)) break;
    const rect = child.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) break;
    host = child;
    current = child;
  }
  return host;
}

/** True when the Turnstile widget is rendered with checkbox-like dimensions. */
export function hasTurnstileCaptcha(): boolean {
  const host = turnstileClickHost();
  if (!host) return false;

  const rect = host.getBoundingClientRect();
  return rect.width >= TURNSTILE_WIDGET_MIN_WIDTH && rect.height >= TURNSTILE_WIDGET_MIN_HEIGHT;
}

/** Viewport click point: 30px right of the widget's left edge, vertically centered. */
export function turnstileClickPoint(): { x: number; y: number } | null {
  const host = turnstileClickHost();
  if (!host) return null;

  host.scrollIntoView({ block: "center", inline: "nearest" });
  if (!host.hasAttribute("tabindex")) {
    host.setAttribute("tabindex", "-1");
  }
  host.focus();

  const rect = host.getBoundingClientRect();
  if (rect.width < TURNSTILE_WIDGET_MIN_WIDTH || rect.height < TURNSTILE_WIDGET_MIN_HEIGHT) {
    return null;
  }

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

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileValuesByName(profile);

  for (const [name, value] of Object.entries(values)) {
    if (name === WORKABLE_PROFILE_FIELDS.resume) continue;
    fillTextInputByName(name, value);
  }
}
