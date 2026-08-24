// BambooHR careers site DOM helpers.

import { isBamboohrCareersListUrl } from "./bamboohrUrls";
import { isProfileFieldName } from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form#job-application-form");
}

export function hasApplyButton(): boolean {
  return document.querySelector('button[data-bi-id="careers-site-apply-button"]') != null;
}

export function clickApplyButton(): boolean {
  const btn = document.querySelector<HTMLElement>('button[data-bi-id="careers-site-apply-button"]');
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  return getForm() != null;
}

/** Post-submit confirmation — Thank You headline + submitted successfully copy. */
export function hasApplySuccess(): boolean {
  const headlines = Array.from(document.querySelectorAll('[data-fabric-component="Headline"]'));
  const thankYou = headlines.find((el) =>
    /^thank you$/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
  );
  if (!thankYou) return false;

  const container =
    thankYou.closest('[data-fabric-component="Section"]') ??
    thankYou.closest('[data-fabric-component="LayoutBox"]')?.parentElement ??
    thankYou.parentElement;

  const text = (container?.textContent ?? "").replace(/\s+/g, " ");
  return /application was submitted successfully|application (has been )?submitted successfully/i.test(
    text
  );
}

export function isSuccessPage(): boolean {
  if (hasApplySuccess()) return true;

  const text = bodyText();
  return (
    (/thank you/i.test(text) && /application was submitted successfully/i.test(text)) ||
    /thank you for applying/i.test(text) ||
    /application was submitted successfully/i.test(text) ||
    /application (has been )?submitted successfully/i.test(text) ||
    /application (has been )?received/i.test(text)
  );
}

/** Org listing ("Current Openings") — closed jobs redirect here from /careers/[id]. */
export function isCareersListPage(): boolean {
  if (isBamboohrCareersListUrl(location.href)) return true;
  if (hasApplyButton() || hasApplyForm() || hasApplySuccess()) return false;
  const headlines = Array.from(document.querySelectorAll('[data-fabric-component="Headline"]'));
  return headlines.some((el) =>
    /^current openings$/i.test((el.textContent ?? "").replace(/\s+/g, " ").trim())
  );
}

export function isClosedPage(): boolean {
  if (isCareersListPage()) return true;
  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function labelForControl(form: HTMLFormElement, control: Element): string {
  const id = control.getAttribute("id");
  if (id) {
    const label = form.querySelector<HTMLElement>(`label[for="${CSS.escape(id)}"]`);
    if (label) return cleanLabelText(label.textContent ?? "");
  }

  const wrapper = control.closest('[data-fabric-component="TextField InputWrapper"], [data-fabric-component="TextArea InputWrapper"], [data-fabric-component="SelectField InputWrapper"]');
  const wrapperLabel = wrapper?.querySelector("label");
  if (wrapperLabel) return cleanLabelText(wrapperLabel.textContent ?? "");

  const fieldset = control.closest("fieldset[data-fabric-component='RadioGroup']");
  const legendLabel = fieldset?.querySelector("legend label");
  if (legendLabel) return cleanLabelText(legendLabel.textContent ?? "");

  return "";
}

function isRequiredLabel(label: Element | null): boolean {
  if (!label) return false;
  if (label.classList.contains("Mui-required")) return true;
  return label.querySelector(".MuiFormLabel-asterisk, .MuiInputLabel-asterisk") != null;
}

function isHoneypotInput(input: HTMLInputElement): boolean {
  if (input.tabIndex === -1 && input.closest('[aria-hidden="true"]')) return true;
  const name = input.name ?? "";
  return /^nickname_/i.test(name);
}

function isVisibleField(el: Element): boolean {
  if (el.closest('[aria-hidden="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

function controlWrapper(el: Element): Element | null {
  return (
    el.closest(
      '[data-fabric-component="TextField InputWrapper"], [data-fabric-component="TextArea InputWrapper"], [data-fabric-component="SelectField InputWrapper"], [data-fabric-component="DatePicker"], [data-fabric-component="Flex"]'
    ) ?? el.parentElement
  );
}

/** BambooHR inline validation under a field ("Please fill in this field."). */
function hasInlineFieldError(el: Element): boolean {
  const wrapper = controlWrapper(el);
  if (!wrapper) return false;
  for (const msg of wrapper.querySelectorAll(
    '[data-fabric-component="InlineMessage"], [data-fabric-component="BodyText"]'
  )) {
    const text = (msg.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/please fill|required|this field|must (be|provide|enter|select)/i.test(text)) return true;
  }
  return false;
}

/** Required via native/ARIA attrs or current validation error — not only the label asterisk. */
function isMarkedOrInvalidRequired(el: Element): boolean {
  if (!isVisibleField(el)) return false;
  if (el.getAttribute("aria-required") === "true") return true;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    if (el.required) return true;
  }
  if (el.getAttribute("aria-invalid") === "true") return true;
  if (el.closest(".Mui-error, [aria-invalid='true']")) return true;
  return hasInlineFieldError(el);
}

/**
 * Visible follow-up control nested with a parent radio/select that already has a value.
 * BambooHR mounts these after a choice (Other → specify, Yes → details, etc.).
 *
 * Only treat the nearest Flex as a follow-up group when it has a single choice control —
 * large section Flex wrappers contain many answered radios and must not pull in every
 * optional sibling text field (Address, previous-employer Title, …).
 */
function isChoiceFollowUpControl(form: HTMLFormElement, el: Element): boolean {
  if (!isVisibleField(el)) return false;

  const container = el.closest('[data-fabric-component="Flex"]');
  if (!container) return false;

  const radioGroups = Array.from(
    container.querySelectorAll<HTMLFieldSetElement>("fieldset[data-fabric-component='RadioGroup']")
  ).filter((fieldset) => !fieldset.contains(el));
  const selects = Array.from(container.querySelectorAll<HTMLSelectElement>("select")).filter(
    (select) => select !== el && !el.contains(select)
  );

  if (radioGroups.length + selects.length !== 1) return false;

  if (radioGroups.length === 1) return radioHasValue(radioGroups[0]!);

  const select = selects[0]!;
  return Boolean(select.name && selectHasValueByName(form, select.name));
}

/** Resolve a usable label for unlabeled / follow-up controls. */
function resolveControlLabel(form: HTMLFormElement, el: Element): string {
  const direct = labelForControl(form, el);
  if (direct) return direct;

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const aria = (el.getAttribute("aria-label") ?? "").trim();
    if (aria) return cleanLabelText(aria);
    const placeholder = (el.getAttribute("placeholder") ?? "").trim();
    if (placeholder) {
      const parent = parentChoiceLabel(el);
      return parent ? `${parent} — ${placeholder}` : placeholder;
    }
  }

  const parent = parentChoiceLabel(el);
  if (parent) return `${parent} — follow-up`;

  if (el instanceof HTMLElement) {
    const name = (el as HTMLInputElement).name?.trim();
    if (name) return name;
    const id = el.id?.trim();
    if (id) return id;
  }
  return "Follow-up field";
}

function parentChoiceLabel(el: Element): string {
  const container = el.closest('[data-fabric-component="Flex"]');
  if (!container) return "";

  for (const fieldset of container.querySelectorAll<HTMLFieldSetElement>(
    "fieldset[data-fabric-component='RadioGroup']"
  )) {
    if (fieldset.contains(el)) continue;
    const label = radioGroupLabel(fieldset);
    if (label) return label;
  }

  const select = container.querySelector("select");
  if (select && select !== el && !el.contains(select)) {
    const wrapper = select.closest('[data-fabric-component="SelectField InputWrapper"]');
    const label = cleanLabelText(wrapper?.querySelector("label")?.textContent ?? "");
    if (label) return label;
  }

  return "";
}

const FOLLOW_UP_DESCRIPTION =
  "This is a follow-up / dependent field that appeared after answering a previous question. Provide a specific answer for this sub-field (not N/A unless truly unknown).";

/** Include unlabeled or conditionally required text/date inputs that standard required-label checks miss. */
function shouldIncludeTextLikeInput(form: HTMLFormElement, input: HTMLInputElement): boolean {
  if (isHoneypotInput(input)) return false;
  if (
    input.type === "hidden" ||
    input.type === "file" ||
    input.type === "radio" ||
    input.type === "checkbox"
  ) {
    return false;
  }
  if (!isVisibleField(input)) return false;
  if (isRequiredTextInput(form, input)) return true;
  if (isMarkedOrInvalidRequired(input)) return true;
  if (isChoiceFollowUpControl(form, input)) return true;
  return false;
}

function shouldIncludeTextarea(form: HTMLFormElement, textarea: HTMLTextAreaElement): boolean {
  if (textarea.readOnly || textarea.tabIndex === -1) return false;
  if (!isVisibleField(textarea)) return false;
  if (isRequiredTextarea(textarea)) return true;
  if (isMarkedOrInvalidRequired(textarea)) return true;
  if (isChoiceFollowUpControl(form, textarea)) return true;
  return false;
}

function shouldIncludeSelect(form: HTMLFormElement, select: HTMLSelectElement): boolean {
  // Native <select> is aria-hidden + zero-sized; check the visible Fabric control instead.
  if (!isVisibleField(selectVisibleRoot(select))) return false;
  if (isRequiredSelect(select)) return true;
  if (select.required || selectFieldIsInvalid(select)) return true;
  if (isChoiceFollowUpControl(form, select)) return true;
  return false;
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

/** Type into a Bamboo date/text input character-by-character (Fabric DatePicker). */
export async function typingText(input: HTMLInputElement, text: string): Promise<void> {
  input.focus();
  input.click();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  setNativeValue(input, "");
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(40);

  let built = "";
  for (const char of text) {
    built += char;
    const proto = window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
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
    await sleep(TYPE_CHAR_DELAY_MS);
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  input.blur();
}

function selectToggleForName(form: HTMLFormElement, name: string): HTMLButtonElement | null {
  const select = form.querySelector<HTMLSelectElement>(`select[name="${CSS.escape(name)}"]`);
  return selectToggleForSelect(select);
}

function selectToggleForSelect(select: HTMLSelectElement | null | undefined): HTMLButtonElement | null {
  if (!select) return null;
  const container = select.closest(".fab-Select");
  return container?.querySelector<HTMLButtonElement>("button.fab-SelectToggle") ?? null;
}

/** Bamboo hides the native <select>; visibility must use the visible toggle/wrapper. */
function selectVisibleRoot(select: HTMLSelectElement): Element {
  return (
    selectToggleForSelect(select) ??
    select.closest('[data-fabric-component="SelectField InputWrapper"]') ??
    select.closest(".fab-Select") ??
    select
  );
}

/** Selected value text — never the empty placeholder ("–Select–"). */
function selectToggleText(toggle: HTMLButtonElement): string {
  if (toggle.querySelector(".fab-SelectToggle__placeholder")) return "";
  const content = toggle.querySelector(".fab-SelectToggle__content");
  return (content?.textContent ?? "").trim();
}

function isSelectPlaceholderText(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return true;
  // Bamboo uses en-dash/em-dash/hyphen variants: –Select–, -Select-, etc.
  return /^[\u2013\u2014\u2212\-]*\s*select\s*[\u2013\u2014\u2212\-]*$/i.test(normalized);
}

export function selectHasValueByName(form: HTMLFormElement, name: string): boolean {
  const select = form.querySelector<HTMLSelectElement>(`select[name="${CSS.escape(name)}"]`);
  if (!select) return false;

  const toggle = selectToggleForSelect(select);
  if (!toggle) return false;

  // Empty / error UI — treat as unfilled even if placeholder text is non-empty.
  if (toggle.getAttribute("aria-invalid") === "true") return false;
  if (toggle.querySelector(".fab-SelectToggle__placeholder")) return false;
  if (toggle.querySelector(".fab-SelectToggle__innerFacade--errorCondition")) return false;
  if (!(select.value ?? "").trim()) return false;

  const text = selectToggleText(toggle);
  if (!text || isSelectPlaceholderText(text)) return false;

  return true;
}

function selectFieldIsInvalid(select: HTMLSelectElement): boolean {
  const toggle = selectToggleForSelect(select);
  if (toggle?.getAttribute("aria-invalid") === "true") return true;
  const wrapper = select.closest('[data-fabric-component="SelectField InputWrapper"]');
  if (wrapper?.querySelector(".Mui-error, [aria-invalid='true']")) return true;
  if (wrapper && hasInlineFieldError(select)) return true;
  return false;
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

const BAMBOO_CLICK_SEQUENCE = [
  "pointerover",
  "pointerenter",
  "mouseover",
  "mouseenter",
  "pointerdown",
  "mousedown",
  "pointerup",
  "mouseup",
  "click",
] as const;

function bambooClickTarget(el: HTMLElement): HTMLElement {
  if (el.matches("button.fab-SelectToggle, .fab-SelectToggle")) {
    const svg = el.querySelector("svg");
    if (svg instanceof SVGElement) return svg as unknown as HTMLElement;
  }

  const row = el.querySelector(".fab-MenuOption__row div");
  if (row instanceof HTMLElement) return row;

  return el;
}

/** BambooHR fab-Select needs a full pointer sequence at element center coordinates. */
function dispatchBambooPointerClick(el: HTMLElement): void {
  const target = bambooClickTarget(el);
  target.scrollIntoView({ block: "center", inline: "center" });

  const r = target.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;

  for (const type of BAMBOO_CLICK_SEQUENCE) {
    const EventClass = type.startsWith("pointer") || type === "click" ? PointerEvent : MouseEvent;
    target.dispatchEvent(
      new EventClass(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: x,
        clientY: y,
        screenX: window.screenX + x,
        screenY: window.screenY + y,
        button: 0,
        buttons: type.includes("down") ? 1 : 0,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        width: 1,
        height: 1,
      })
    );
  }
}

function menuForToggle(toggle: HTMLButtonElement): Element | null {
  const menuId = toggle.getAttribute("data-menu-id");
  if (!menuId) return null;
  return document.querySelector(`[data-helium-id="${CSS.escape(menuId)}"]`);
}

export async function closeFabricMenu(): Promise<void> {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
}

export async function extractSelectOptionsByName(name: string): Promise<string[]> {
  const form = getForm();
  if (!form) return [];

  const toggle = selectToggleForName(form, name);
  if (!toggle) return [];

  dispatchBambooPointerClick(toggle);
  await sleep(200);

  const deadline = Date.now() + 3000;
  let options: string[] = [];
  while (Date.now() < deadline) {
    const menu = menuForToggle(toggle);
    if (menu) {
      options = Array.from(menu.querySelectorAll(".fab-MenuOption"))
        .map((option) => (option.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  await closeFabricMenu();
  return options;
}

export async function fillSelectByName(name: string, value: string): Promise<boolean> {
  const form = getForm();
  if (!form) return false;
  if (selectHasValueByName(form, name)) return true;

  const toggle = selectToggleForName(form, name);
  if (!toggle) return false;

  dispatchBambooPointerClick(toggle);
  await sleep(200);

  const wanted = normalizeChoice(value);
  const deadline = Date.now() + 3000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    const menu = menuForToggle(toggle);
    if (menu) {
      options = Array.from(menu.querySelectorAll<HTMLElement>(".fab-MenuOption"));
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  if (options.length === 0) {
    await closeFabricMenu();
    return false;
  }

  const match =
    options.find((option) => normalizeChoice(option.textContent ?? "") === wanted) ??
    options.find((option) => normalizeChoice(option.textContent ?? "").includes(wanted)) ??
    options.find((option) => wanted.includes(normalizeChoice(option.textContent ?? ""))) ??
    options[0];

  if (match) dispatchBambooPointerClick(match);
  await sleep(200);
  return selectHasValueByName(form, name);
}

function radioGroupLabel(fieldset: HTMLFieldSetElement): string {
  const label = fieldset.querySelector("legend label");
  return cleanLabelText(label?.textContent ?? "");
}

function radioInputs(fieldset: HTMLFieldSetElement): HTMLInputElement[] {
  return Array.from(fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
}

function radioOptionLabel(input: HTMLInputElement, fieldset: HTMLFieldSetElement): string {
  const id = input.id;
  const label = id ? fieldset.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`) : null;
  const text = label?.querySelector(".MuiFormControlLabel-label")?.textContent ?? label?.textContent ?? input.value;
  return cleanLabelText(text ?? "");
}

export function extractRadioOptions(fieldset: HTMLFieldSetElement): string[] {
  return radioInputs(fieldset).map((input) => radioOptionLabel(input, fieldset)).filter(Boolean);
}

function radioOptionMatches(input: HTMLInputElement, fieldset: HTMLFieldSetElement, wanted: string): boolean {
  const label = normalizeChoice(radioOptionLabel(input, fieldset));
  const value = normalizeChoice(input.value);
  return (
    label === wanted ||
    value === wanted ||
    label.includes(wanted) ||
    wanted.includes(label)
  );
}

export function fillRadioGroup(fieldset: HTMLFieldSetElement, value: string): boolean {
  const wanted = normalizeChoice(value);
  const inputs = radioInputs(fieldset);
  const checked = inputs.find((input) => input.checked);
  if (checked && radioOptionMatches(checked, fieldset, wanted)) return true;

  const match =
    inputs.find((input) => radioOptionMatches(input, fieldset, wanted)) ?? inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function radioHasValue(fieldset: HTMLFieldSetElement): boolean {
  return radioInputs(fieldset).some((input) => input.checked);
}

function textControlHasValue(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  return (el.value ?? "").trim().length > 0;
}

/** Label for a BambooHR FileUpload block (sibling BodyText: "Resume*", "Cover Letter"). */
function fileUploadSectionLabel(el: Element): string {
  const flex = el.closest('[data-fabric-component="Flex"]') ?? el.parentElement;
  if (!flex) return "";
  for (const node of flex.querySelectorAll('[data-fabric-component="BodyText"]')) {
    if (el.contains(node)) continue;
    const text = cleanLabelText(node.textContent ?? "");
    if (text) return text;
  }
  return cleanLabelText(flex.querySelector('[data-fabric-component="BodyText"]')?.textContent ?? "");
}

function isCoverLetterUploadLabel(label: string): boolean {
  return /\bcover\s*letter\b/i.test(label);
}

function isResumeUploadLabel(label: string): boolean {
  return /\bresume\b|\bcv\b/i.test(label);
}

/** Stable field id for required BambooHR cover letter (ChatGPT → PDF blob). */
export const BAMBOO_COVER_LETTER_FIELD = "coverLetter";

function fileUploadRequiredByLabel(el: Element): boolean {
  return /\*/.test(fileUploadSectionLabel(el));
}

/** Cover Letter FileUpload root. */
function coverLetterFileUploadRoot(form: HTMLFormElement): Element | null {
  for (const upload of form.querySelectorAll('[data-fabric-component="FileUpload"]')) {
    if (isCoverLetterUploadLabel(fileUploadSectionLabel(upload))) return upload;
  }

  const hidden = form.querySelector('input[name="coverLetterFileId"]');
  return (
    hidden?.closest('[data-fabric-component="Flex"]')?.querySelector('[data-fabric-component="FileUpload"]') ??
    null
  );
}

/** True when Cover Letter is marked required (asterisk / native required / invalid). */
export function isCoverLetterRequired(form: HTMLFormElement): boolean {
  const upload = coverLetterFileUploadRoot(form);
  if (!upload) return false;
  if (fileUploadRequiredByLabel(upload)) return true;
  const input = upload.querySelector<HTMLInputElement>('input[type="file"]');
  if (input && (input.required || isMarkedOrInvalidRequired(input))) return true;
  return false;
}

function coverLetterFileInput(form: HTMLFormElement): HTMLInputElement | null {
  const upload = coverLetterFileUploadRoot(form);
  if (upload) {
    const input = upload.querySelector<HTMLInputElement>('input[type="file"]');
    if (input) return input;
  }

  const hidden = form.querySelector('input[name="coverLetterFileId"]');
  const fromFlex = hidden
    ?.closest('[data-fabric-component="Flex"]')
    ?.querySelector<HTMLInputElement>('input[type="file"]');
  if (fromFlex) return fromFlex;

  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) {
    if (isCoverLetterUploadLabel(fileUploadSectionLabel(input))) return input;
  }
  return null;
}

export function coverLetterUploaded(form: HTMLFormElement): boolean {
  const hidden = form.querySelector<HTMLInputElement>('input[name="coverLetterFileId"]');
  if ((hidden?.value ?? "").trim().length > 0) return true;

  const upload = coverLetterFileUploadRoot(form);
  if (!upload) return false;

  const fileInput = upload.querySelector<HTMLInputElement>('input[type="file"]');
  if (fileInput instanceof HTMLInputElement && (fileInput.files?.length ?? 0) > 0) return true;

  return fileUploadShowsFilename(upload);
}

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;
  if (coverLetterUploaded(form)) return true;

  const input = coverLetterFileInput(form);
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "cover letter.pdf", { type: "application/pdf" });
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

/** Resume FileUpload root (never Cover Letter — it often appears first in the DOM). */
function resumeFileUploadRoot(form: HTMLFormElement): Element | null {
  for (const upload of form.querySelectorAll('[data-fabric-component="FileUpload"]')) {
    const label = fileUploadSectionLabel(upload);
    if (isCoverLetterUploadLabel(label)) continue;
    if (isResumeUploadLabel(label)) return upload;
  }

  const hidden = form.querySelector('input[name="resumeFileId"]');
  return (
    hidden?.closest('[data-fabric-component="Flex"]')?.querySelector('[data-fabric-component="FileUpload"]') ??
    null
  );
}

function resumeFileInput(form: HTMLFormElement): HTMLInputElement | null {
  const upload = resumeFileUploadRoot(form);
  if (upload) {
    const input = upload.querySelector<HTMLInputElement>('input[type="file"]');
    if (input) return input;
  }

  const hidden = form.querySelector('input[name="resumeFileId"]');
  const fromResumeFlex = hidden
    ?.closest('[data-fabric-component="Flex"]')
    ?.querySelector<HTMLInputElement>('input[type="file"]');
  if (fromResumeFlex) return fromResumeFlex;

  // Last resort: first file input that is not under Cover Letter.
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) {
    const label = fileUploadSectionLabel(input);
    if (isCoverLetterUploadLabel(label)) continue;
    if (isResumeUploadLabel(label) || !label) return input;
  }
  return null;
}

function fileUploadShowsFilename(upload: Element): boolean {
  const name = upload.querySelector('[data-fabric-component="FileUploadList"] [class*="-name"]');
  if ((name?.textContent ?? "").trim().length > 0) return true;
  const statusText = upload.querySelector('[data-fabric-component="BodyText"]')?.textContent ?? "";
  return statusText.trim().length > 0 && !/no file selected/i.test(statusText);
}

export function resumeUploaded(form: HTMLFormElement): boolean {
  const hidden = form.querySelector<HTMLInputElement>('input[name="resumeFileId"]');
  if ((hidden?.value ?? "").trim().length > 0) return true;

  const upload = resumeFileUploadRoot(form);
  if (!upload) return false;

  const fileInput = upload.querySelector<HTMLInputElement>('input[type="file"]');
  if (fileInput instanceof HTMLInputElement && (fileInput.files?.length ?? 0) > 0) return true;

  return fileUploadShowsFilename(upload);
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;

  const input = resumeFileInput(form);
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

export function hasRecaptcha(): boolean {
  const form = getForm();
  if (!form) return false;
  return form.querySelector("#g-recaptcha-response, .g-recaptcha") != null;
}

export function recaptchaTokenPresent(): boolean {
  const token = document.querySelector<HTMLTextAreaElement>("#g-recaptcha-response")?.value ?? "";
  return token.trim().length > 0;
}

export function clickSubmitApplication(): boolean {
  const btn = document.querySelector<HTMLElement>(
    '[data-fabric-component="ActionFooter"] button[type="submit"][form="job-application-form"]'
  );
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasSubmitApplicationButton(): boolean {
  return (
    document.querySelector(
      '[data-fabric-component="ActionFooter"] button[type="submit"][form="job-application-form"]'
    ) != null
  );
}

export type BambooFieldKind = "text" | "textarea" | "select" | "radio" | "checkbox" | "file" | "date";

export interface BambooFieldRef {
  id: string;
  label: string;
  kind: BambooFieldKind;
  name?: string;
  /** Date format from the input placeholder (e.g. "dd mon yyyy"). */
  placeholder?: string;
  /** Extra context for ChatGPT (e.g. dependent "Other" specify fields). */
  description?: string;
  element: Element;
}

function isRequiredTextInput(form: HTMLFormElement, input: HTMLInputElement): boolean {
  if (isHoneypotInput(input)) return false;
  if (
    input.type === "hidden" ||
    input.type === "file" ||
    input.type === "radio" ||
    input.type === "checkbox"
  ) {
    return false;
  }
  const label = labelForControl(form, input);
  if (!label) return false;
  const wrapper = input.closest('[data-fabric-component="TextField InputWrapper"]');
  return isRequiredLabel(wrapper?.querySelector("label") ?? null);
}

function checkboxLabel(input: HTMLInputElement): string {
  const root = input.closest('[data-fabric-component="Checkbox"]') ?? input.closest("label");
  const content =
    root?.querySelector(".fabric-wk2lju-labelContent")?.textContent ??
    root?.querySelector(".MuiFormControlLabel-label")?.textContent ??
    input.closest("label")?.textContent ??
    "";
  return cleanLabelText(content) || input.name || input.id;
}

function isRequiredCheckbox(input: HTMLInputElement): boolean {
  if (input.type !== "checkbox") return false;
  if (input.required) return true;
  const label =
    input.closest("label") ??
    input.closest('[data-fabric-component="Checkbox"]')?.querySelector("label") ??
    null;
  return isRequiredLabel(label);
}

export function fillCheckbox(input: HTMLInputElement): boolean {
  if (input.checked) return true;
  input.click();
  if (input.checked) return true;
  // Fabric/MUI sometimes needs the visible box or label click.
  const box = input
    .closest('[data-fabric-component="Checkbox"]')
    ?.querySelector<HTMLElement>(".MuiCheckbox-root, .fabric-chjiqd-unselectedBox");
  box?.click();
  if (input.checked) return true;
  input.closest("label")?.click();
  return input.checked;
}

function isRequiredTextarea(textarea: HTMLTextAreaElement): boolean {
  if (textarea.readOnly || textarea.tabIndex === -1) return false;
  const wrapper = textarea.closest('[data-fabric-component="TextArea InputWrapper"]');
  return isRequiredLabel(wrapper?.querySelector("label") ?? null);
}

function isRequiredSelect(select: HTMLSelectElement): boolean {
  if (!select.required) return false;
  const wrapper = select.closest('[data-fabric-component="SelectField InputWrapper"]');
  const label = wrapper?.querySelector("label") ?? null;
  return isRequiredLabel(label);
}

function fieldIsFilled(ref: BambooFieldRef, form: HTMLFormElement): boolean {
  switch (ref.kind) {
    case "text":
    case "textarea":
    case "date": {
      const el = ref.element as HTMLInputElement | HTMLTextAreaElement;
      return textControlHasValue(el);
    }
    case "select":
      return ref.name ? selectHasValueByName(form, ref.name) : false;
    case "radio":
      return radioHasValue(ref.element as HTMLFieldSetElement);
    case "checkbox":
      return (ref.element as HTMLInputElement).checked;
    case "file":
      if (
        ref.id === BAMBOO_COVER_LETTER_FIELD ||
        isCoverLetterUploadLabel(ref.label)
      ) {
        return coverLetterUploaded(form);
      }
      return resumeUploaded(form);
    default:
      return false;
  }
}

function isDatePlaceholder(placeholder: string): boolean {
  const s = placeholder.trim().toLowerCase();
  if (!s) return false;
  if (/^(mm\/dd\/yyyy|dd\/mm\/yyyy|yyyy-mm-dd|dd mon yyyy|mon dd,? yyyy)$/i.test(s)) return true;
  // Generic date-mask placeholders used by Fabric DatePicker.
  return /\b(yyyy|mm|dd|mon)\b/i.test(s) && !/\bhttps?:\/\//i.test(s);
}

function isDatePickerInput(input: HTMLInputElement): boolean {
  if (input.closest('[data-fabric-component="DatePicker"]')) return true;
  return isDatePlaceholder(input.placeholder ?? "");
}

export function extractFieldRefs(form: HTMLFormElement): BambooFieldRef[] {
  const refs: BambooFieldRef[] = [];
  const seen = new Set<Element>();

  const pushRef = (ref: BambooFieldRef): void => {
    if (seen.has(ref.element)) return;
    seen.add(ref.element);
    refs.push(ref);
  };

  form.querySelectorAll<HTMLInputElement>("input").forEach((input) => {
    if (input.type === "file") {
      const label = fileUploadSectionLabel(input) || "Resume";
      const requiredByLabel = fileUploadRequiredByLabel(input);

      if (isCoverLetterUploadLabel(label)) {
        if (!input.required && !isMarkedOrInvalidRequired(input) && !requiredByLabel) return;
        pushRef({
          id: BAMBOO_COVER_LETTER_FIELD,
          label: "Cover Letter",
          kind: "file",
          element: input,
        });
        return;
      }

      if (!isResumeUploadLabel(label) && label !== "Resume") return;
      if (!input.required && !isMarkedOrInvalidRequired(input) && !requiredByLabel) return;
      pushRef({
        id: "Resume",
        label: cleanLabelText(label.replace(/\*+\s*$/, "")) || "Resume",
        kind: "file",
        element: input,
      });
      return;
    }

    if (input.type === "checkbox") {
      if (!isRequiredCheckbox(input) && !isMarkedOrInvalidRequired(input)) return;
      const label = checkboxLabel(input);
      const id = input.name || input.id || label;
      pushRef({
        id,
        label,
        kind: "checkbox",
        name: input.name || undefined,
        element: input,
      });
      return;
    }

    if (isDatePickerInput(input)) {
      if (!shouldIncludeTextLikeInput(form, input) && !isRequiredDateInput(form, input)) return;
      const label = resolveControlLabel(form, input);
      const placeholder = (input.placeholder ?? "").trim();
      const followUp =
        !isRequiredDateInput(form, input) &&
        (isMarkedOrInvalidRequired(input) || isChoiceFollowUpControl(form, input));
      pushRef({
        id: input.name || input.id || label,
        label,
        kind: "date",
        name: input.name || input.id,
        placeholder: placeholder || undefined,
        description: followUp ? FOLLOW_UP_DESCRIPTION : undefined,
        element: input,
      });
      return;
    }

    if (!shouldIncludeTextLikeInput(form, input)) return;
    const label = resolveControlLabel(form, input);
    const followUp =
      !isRequiredTextInput(form, input) &&
      (isMarkedOrInvalidRequired(input) || isChoiceFollowUpControl(form, input));
    pushRef({
      id: input.name || label,
      label,
      kind: "text",
      name: input.name || undefined,
      description: followUp ? FOLLOW_UP_DESCRIPTION : undefined,
      element: input,
    });
  });

  form.querySelectorAll<HTMLTextAreaElement>("textarea").forEach((textarea) => {
    if (!shouldIncludeTextarea(form, textarea)) return;
    const label = resolveControlLabel(form, textarea);
    const followUp =
      !isRequiredTextarea(textarea) &&
      (isMarkedOrInvalidRequired(textarea) || isChoiceFollowUpControl(form, textarea));
    pushRef({
      id: textarea.name || label,
      label,
      kind: "textarea",
      name: textarea.name || undefined,
      description: followUp ? FOLLOW_UP_DESCRIPTION : undefined,
      element: textarea,
    });
  });

  form.querySelectorAll<HTMLSelectElement>("select").forEach((select) => {
    if (!shouldIncludeSelect(form, select)) return;
    const wrapper = select.closest('[data-fabric-component="SelectField InputWrapper"]');
    const label =
      cleanLabelText(wrapper?.querySelector("label")?.textContent ?? "") ||
      resolveControlLabel(form, select);
    if (!label) return;
    const followUp =
      !isRequiredSelect(select) &&
      (selectFieldIsInvalid(select) || isChoiceFollowUpControl(form, select));
    pushRef({
      id: select.name || label,
      label,
      kind: "select",
      name: select.name,
      description: followUp ? FOLLOW_UP_DESCRIPTION : undefined,
      element: select,
    });
  });

  form.querySelectorAll<HTMLFieldSetElement>("fieldset[data-fabric-component='RadioGroup']").forEach(
    (fieldset) => {
      if (!isVisibleField(fieldset)) return;
      const required =
        fieldset.getAttribute("aria-required") === "true" ||
        isMarkedOrInvalidRequired(fieldset) ||
        isChoiceFollowUpControl(form, fieldset);
      if (!required) return;
      const label = radioGroupLabel(fieldset) || resolveControlLabel(form, fieldset);
      if (!label) return;
      const followUp = fieldset.getAttribute("aria-required") !== "true";
      pushRef({
        id: label,
        label,
        kind: "radio",
        description: followUp ? FOLLOW_UP_DESCRIPTION : undefined,
        element: fieldset,
      });
    }
  );

  return refs;
}

function isRequiredDateInput(form: HTMLFormElement, input: HTMLInputElement): boolean {
  const label = labelForControl(form, input);
  if (!label) return false;
  const wrapper = input.closest('[data-fabric-component="TextField InputWrapper"]');
  return isRequiredLabel(wrapper?.querySelector("label") ?? null);
}

export function fieldSource(ref: BambooFieldRef): "profile" | "question" {
  if (ref.kind === "file") {
    if (ref.id === BAMBOO_COVER_LETTER_FIELD || isCoverLetterUploadLabel(ref.label)) {
      return "question";
    }
    return "profile";
  }
  // Required BambooHR checkboxes are acknowledgments (consent / certify) — auto-check.
  if (ref.kind === "checkbox") return "profile";
  if (ref.name && isProfileFieldName(ref.name)) return "profile";
  return "question";
}

export function fieldRefIsFilled(ref: BambooFieldRef): boolean {
  const form = getForm();
  if (!form) return false;
  return fieldIsFilled(ref, form);
}
