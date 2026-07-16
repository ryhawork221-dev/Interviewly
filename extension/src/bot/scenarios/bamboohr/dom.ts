// BambooHR careers site DOM helpers.

import { isProfileFieldLabel, isProfileFieldName } from "./profileMap";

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

export function isClosedPage(): boolean {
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
  const container = select?.closest(".fab-Select");
  return container?.querySelector<HTMLButtonElement>("button.fab-SelectToggle") ?? null;
}

function selectToggleText(toggle: HTMLButtonElement): string {
  const content = toggle.querySelector(".fab-SelectToggle__content");
  if (content) return (content.textContent ?? "").trim();
  return (toggle.querySelector(".fab-SelectToggle__placeholder")?.textContent ?? "").trim();
}

export function selectHasValueByName(form: HTMLFormElement, name: string): boolean {
  const toggle = selectToggleForName(form, name);
  if (!toggle) return false;
  const text = selectToggleText(toggle);
  return text.length > 0 && !/^–select–$/i.test(text.replace(/\s+/g, " "));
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

export function fillRadioGroup(fieldset: HTMLFieldSetElement, value: string): boolean {
  if (radioHasValue(fieldset)) return true;

  const wanted = normalizeChoice(value);
  const inputs = radioInputs(fieldset);
  const match =
    inputs.find((input) => normalizeChoice(radioOptionLabel(input, fieldset)) === wanted) ??
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => normalizeChoice(radioOptionLabel(input, fieldset)).includes(wanted)) ??
    inputs[0];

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

export function resumeUploaded(form: HTMLFormElement): boolean {
  const hidden = form.querySelector<HTMLInputElement>('input[name="resumeFileId"]');
  if ((hidden?.value ?? "").trim().length > 0) return true;

  const fileInput = form.querySelector<HTMLInputElement>('input[type="file"][aria-label="file-input"]');
  if (fileInput instanceof HTMLInputElement && (fileInput.files?.length ?? 0) > 0) return true;

  const uploadRoot = form.querySelector('[data-fabric-component="FileUpload"]');
  const statusText = uploadRoot?.querySelector('[data-fabric-component="BodyText"]')?.textContent ?? "";
  return statusText.trim().length > 0 && !/no file selected/i.test(statusText);
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;

  const input = form.querySelector<HTMLInputElement>('input[type="file"][aria-label="file-input"]');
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

  form.querySelectorAll<HTMLInputElement>("input").forEach((input) => {
    if (input.type === "file" && input.required) {
      refs.push({
        id: "Resume",
        label: "Resume",
        kind: "file",
        element: input,
      });
      return;
    }

    if (input.type === "checkbox") {
      if (!isRequiredCheckbox(input)) return;
      const label = checkboxLabel(input);
      const id = input.name || input.id || label;
      refs.push({
        id,
        label,
        kind: "checkbox",
        name: input.name || undefined,
        element: input,
      });
      return;
    }

    if (isDatePickerInput(input)) {
      const label = labelForControl(form, input);
      if (!label) return;
      const wrapper = input.closest('[data-fabric-component="TextField InputWrapper"]');
      if (!isRequiredLabel(wrapper?.querySelector("label") ?? null)) return;
      const placeholder = (input.placeholder ?? "").trim();
      refs.push({
        id: label,
        label,
        kind: "date",
        name: input.name || input.id,
        placeholder: placeholder || undefined,
        element: input,
      });
      return;
    }

    if (!isRequiredTextInput(form, input)) return;
    const label = labelForControl(form, input);
    refs.push({
      id: label,
      label,
      kind: "text",
      name: input.name,
      element: input,
    });
  });

  form.querySelectorAll<HTMLTextAreaElement>("textarea").forEach((textarea) => {
    if (!isRequiredTextarea(textarea)) return;
    const label = labelForControl(form, textarea);
    refs.push({
      id: label,
      label,
      kind: "textarea",
      name: textarea.name,
      element: textarea,
    });
  });

  form.querySelectorAll<HTMLSelectElement>("select").forEach((select) => {
    if (!isRequiredSelect(select)) return;
    const wrapper = select.closest('[data-fabric-component="SelectField InputWrapper"]');
    const label = cleanLabelText(wrapper?.querySelector("label")?.textContent ?? "");
    if (!label) return;
    refs.push({
      id: label,
      label,
      kind: "select",
      name: select.name,
      element: select,
    });
  });

  form.querySelectorAll<HTMLFieldSetElement>("fieldset[data-fabric-component='RadioGroup']").forEach((fieldset) => {
    if (fieldset.getAttribute("aria-required") !== "true") return;
    const label = radioGroupLabel(fieldset);
    if (!label) return;
    refs.push({
      id: label,
      label,
      kind: "radio",
      element: fieldset,
    });
  });

  return refs;
}

export function fieldSource(ref: BambooFieldRef): "profile" | "question" {
  if (ref.kind === "file") return "profile";
  // Required BambooHR checkboxes are acknowledgments (consent / certify) — auto-check.
  if (ref.kind === "checkbox") return "profile";
  if (ref.name && isProfileFieldName(ref.name)) return "profile";
  if (isProfileFieldLabel(ref.label)) return "profile";
  return "question";
}

export function fieldRefIsFilled(ref: BambooFieldRef): boolean {
  const form = getForm();
  if (!form) return false;
  return fieldIsFilled(ref, form);
}
