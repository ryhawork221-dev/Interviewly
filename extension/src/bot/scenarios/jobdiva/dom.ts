import { findAnswerForField } from "../../answers";
import type { BotFormField, BotProfileDetail } from "../../types";

const PROFILE_FIELD_LABELS = ["First Name", "Last Name", "Email", "Phone"] as const;

function isProfileFieldLabel(labelText: string): boolean {
  return PROFILE_FIELD_LABELS.some((prefix) => labelText.startsWith(prefix));
}

function isResumeUploadLabel(labelText: string): boolean {
  return labelText.startsWith("Upload Your Resume");
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function buttonWithSpanText(text: string, root: ParentNode = document): HTMLButtonElement | null {
  for (const btn of root.querySelectorAll<HTMLButtonElement>("button")) {
    for (const span of btn.querySelectorAll("span")) {
      if (span.textContent?.trim() === text) return btn;
    }
  }
  return null;
}

function modalVisible(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  if (el.classList.contains("show")) return true;
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

export function hasApplyNowButton(): boolean {
  if (modalVisible("applyOptionsModal") || modalVisible("quickApplyModal")) return false;
  return buttonWithSpanText("Apply Now") !== null;
}

export function clickApplyNowButton(): boolean {
  const btn = buttonWithSpanText("Apply Now");
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasApplyOptionsModal(): boolean {
  return modalVisible("applyOptionsModal");
}

export function hasQuickApplyOptionButton(): boolean {
  const modal = document.getElementById("applyOptionsModal");
  if (!modal) return false;
  return buttonWithSpanText("Quick Apply (No Account)", modal) !== null;
}

export function clickQuickApplyOptionButton(): boolean {
  const modal = document.getElementById("applyOptionsModal");
  if (!modal) return false;
  const btn = buttonWithSpanText("Quick Apply (No Account)", modal);
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasQuickApplyModal(): boolean {
  return modalVisible("quickApplyModal");
}

/** Post-submit confirmation inside #quickApplyModal. */
export function hasQuickApplySuccess(): boolean {
  const root = document.getElementById("quickApplyModal");
  if (!root || !modalVisible("quickApplyModal")) return false;
  return /you've applied! good luck!/i.test(root.textContent ?? "");
}

function quickApplyRoot(): Element | null {
  return document.getElementById("quickApplyModal");
}

function normalizedLabelText(label: Element): string {
  return (label.textContent ?? "").replace(/\*/g, "").trim();
}

function textInputForLabel(label: Element): HTMLInputElement | HTMLTextAreaElement | null {
  const layout = label.closest(".jd-form-layout");
  return (
    layout?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "input.form-control.jd-form, input.jd-form[type='text'], input.jd-form[type='tel'], input.jd-form[type='date'], textarea.form-control.jd-form"
    ) ?? null
  );
}

const WEEK_WORDS: Record<string, number> = {
  a: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

function toIsoFromParts(year: number, month: number, day: number): string | null {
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

function addDaysIso(days: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Normalize date answers to yyyy-mm-dd for input[type=date].
 * Accepts ISO, mm/dd/yyyy, and relative phrases ChatGPT often returns
 * (e.g. "Two weeks after accepting an offer", "immediately").
 */
export function toIsoDateValue(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return toIsoFromParts(Number(v.slice(0, 4)), Number(v.slice(5, 7)), Number(v.slice(8, 10)));
  }

  const slash = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    let year = Number(slash[3]);
    if (slash[3].length === 2) year += 2000;
    return toIsoFromParts(year, month, day);
  }

  const lower = v.toLowerCase();
  if (/^(immediately|asap|now|today|right away)\b/.test(lower)) return addDaysIso(0);

  const weekMatch = lower.match(/\b(\d+|a|one|two|three|four|five|six|seven|eight)\s*\+?\s*weeks?\b/);
  if (weekMatch) {
    const n = WEEK_WORDS[weekMatch[1]] ?? Number(weekMatch[1]);
    if (Number.isFinite(n) && n > 0 && n <= 52) return addDaysIso(Math.round(n * 7));
  }

  const dayMatch = lower.match(/\b(\d+)\s*days?\b/);
  if (dayMatch) {
    const n = Number(dayMatch[1]);
    if (Number.isFinite(n) && n >= 0 && n <= 365) return addDaysIso(n);
  }

  return null;
}

function isDateInput(input: HTMLInputElement | HTMLTextAreaElement): input is HTMLInputElement {
  return input instanceof HTMLInputElement && input.type === "date";
}

const DATE_FIELD_DESCRIPTION =
  "Answer must be a calendar date in exactly yyyy-mm-dd (e.g. 2026-09-29). Never use phrases like two weeks, immediately, ASAP, or N/A.";

function fillTextInput(input: HTMLInputElement | HTMLTextAreaElement, value: string): boolean {
  let toSet = value.trim();
  if (!toSet) return false;
  if (isDateInput(input)) {
    const iso = toIsoDateValue(toSet);
    if (!iso) return false;
    toSet = iso;
  }
  setNativeValue(input, toSet);
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return (input.value ?? "").trim().length > 0;
}

function selectControlForLabel(label: Element): Element | null {
  const layout = label.closest(".jd-form-layout");
  return layout?.querySelector(".dropdown.jd-form-select") ?? null;
}

function dropdownItemLabel(item: Element): string {
  const clone = item.cloneNode(true) as Element;
  clone.querySelectorAll("input").forEach((el) => el.remove());
  return (clone.textContent ?? "").trim();
}

function extractSelectOptions(select: Element): string[] {
  return Array.from(select.querySelectorAll(".dropdown-menu .dropdown-item"))
    .map(dropdownItemLabel)
    .filter(Boolean);
}

function selectHasValue(select: Element): boolean {
  const display = select.querySelector("button.jd-form .text-truncate");
  const text = (display?.textContent ?? "").trim();
  if (text) return true;
  return Array.from(
    select.querySelectorAll<HTMLInputElement>('.dropdown-menu input[type="checkbox"]')
  ).some((cb) => cb.checked);
}

function fillSelectControl(select: Element, value: string): boolean {
  if (selectHasValue(select)) return true;

  const wanted = normalizeChoice(value);
  const items = Array.from(select.querySelectorAll(".dropdown-menu .dropdown-item"));
  const match =
    items.find((item) => normalizeChoice(dropdownItemLabel(item)) === wanted) ??
    items.find((item) => normalizeChoice(dropdownItemLabel(item)).includes(wanted)) ??
    items.find((item) => wanted.includes(normalizeChoice(dropdownItemLabel(item))));

  if (!match) return false;

  const checkbox = match.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox) {
    if (!checkbox.checked) checkbox.click();
    return checkbox.checked;
  }

  (match as HTMLElement).click();
  return selectHasValue(select);
}

function inputForLabel(labelText: string, root: ParentNode): HTMLInputElement | null {
  for (const label of root.querySelectorAll("label.jd-label")) {
    const text = normalizedLabelText(label);
    if (!text.startsWith(labelText)) continue;
    const input = textInputForLabel(label);
    if (input instanceof HTMLInputElement) return input;
  }
  return null;
}

function fieldIsRequired(
  label: Element,
  input: HTMLInputElement | HTMLTextAreaElement | null
): boolean {
  if (input) return input.required || label.querySelector(".jd-text-red") !== null;
  return label.querySelector(".jd-text-red") !== null;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, data: value }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** JobDiva privacy / SMS / data-processing checkboxes use label.jd-checkbox. */
function consentCheckboxes(root: ParentNode): HTMLInputElement[] {
  const result: HTMLInputElement[] = [];
  for (const wrapper of root.querySelectorAll("label.jd-checkbox")) {
    const input = wrapper.querySelector<HTMLInputElement>("input[type='checkbox']");
    if (input) result.push(input);
  }
  return result;
}

function consentCheckboxesValid(root: ParentNode): boolean {
  const boxes = consentCheckboxes(root);
  if (boxes.length === 0) return true;
  return boxes.every((cb) => cb.checked);
}

/** Required consent / privacy checkboxes in the quick apply modal. */
export function fillConsentCheckboxes(): void {
  const root = quickApplyRoot();
  if (!root) return;
  for (const checkbox of consentCheckboxes(root)) {
    if (!checkbox.checked) checkbox.click();
  }
}

export function fillQuickApplyForm(profile: BotProfileDetail): void {
  const root = quickApplyRoot();
  if (!root) return;

  const firstName = profile.firstName?.trim() ?? "";
  const lastName = profile.lastName?.trim() ?? "";
  const email = profile.email?.trim() ?? "";
  const phone = profile.phone?.trim() ?? "";

  const first = inputForLabel("First Name", root);
  const last = inputForLabel("Last Name", root);
  const emailEl = inputForLabel("Email", root);
  const phoneEl = inputForLabel("Phone", root);

  if (first && firstName) setNativeValue(first, firstName);
  if (last && lastName) setNativeValue(last, lastName);
  if (emailEl && email) setNativeValue(emailEl, email);
  if (phoneEl && phone) setNativeValue(phoneEl, phone);
}

/** Required custom questions in the quick apply modal (label used as answer key). */
export function extractQuickApplyQuestionFields(): BotFormField[] {
  const root = quickApplyRoot();
  if (!root) return [];

  const fields: BotFormField[] = [];
  for (const label of root.querySelectorAll("label.jd-label")) {
    const text = normalizedLabelText(label);
    if (!text || isProfileFieldLabel(text) || isResumeUploadLabel(text)) continue;
    if (!fieldIsRequired(label, null)) continue;

    const select = selectControlForLabel(label);
    if (select) {
      if (selectHasValue(select)) continue;
      const options = extractSelectOptions(select);
      fields.push({
        id: text,
        label: text,
        type: "select",
        required: true,
        options: options.length ? options : undefined,
        source: "question",
      });
      continue;
    }

    const input = textInputForLabel(label);
    if (!input) continue;
    if ((input.value ?? "").trim()) continue;

    const date = isDateInput(input);
    fields.push({
      id: text,
      label: text,
      type: date ? "date" : "text",
      required: true,
      source: "question",
      description: date ? DATE_FIELD_DESCRIPTION : undefined,
    });
  }
  return fields;
}

export function fillQuickApplyQuestions(answers: Record<string, string | string[]>): void {
  const root = quickApplyRoot();
  if (!root) return;

  for (const label of root.querySelectorAll("label.jd-label")) {
    const text = normalizedLabelText(label);
    if (!text || isProfileFieldLabel(text) || isResumeUploadLabel(text)) continue;

    const select = selectControlForLabel(label);
    const input = select ? null : textInputForLabel(label);
    const field: BotFormField = {
      id: text,
      label: text,
      type: input && isDateInput(input) ? "date" : select ? "select" : "text",
      required: true,
      source: "question",
    };
    const raw = findAnswerForField(field, answers);
    if (raw == null) continue;
    const value = (Array.isArray(raw) ? raw[0] : String(raw)).trim();
    if (!value) continue;

    if (select) {
      if (!selectHasValue(select)) fillSelectControl(select, value);
      continue;
    }

    if (!input || (input.value ?? "").trim()) continue;
    fillTextInput(input, value);
  }
}

export function attachQuickApplyResume(dataBase64: string, filename: string): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  const input = root.querySelector<HTMLInputElement>('input[type="file"]');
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

/** True when the quick apply modal exposes a native resume file input. */
export function hasQuickApplyResumeFileInput(): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  return root.querySelector('input[type="file"]') instanceof HTMLInputElement;
}

export function quickApplyResumeUploaded(): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  const card = root.querySelector(".jd-dropzone-filecard span");
  return (card?.textContent ?? "").trim().length > 0;
}

function fieldHasValue(labelText: string, root: ParentNode): boolean {
  const input = inputForLabel(labelText, root);
  return (input?.value ?? "").trim().length > 0;
}

function requiredFieldsValid(root: ParentNode): boolean {
  for (const label of root.querySelectorAll("label.jd-label")) {
    const text = normalizedLabelText(label);
    if (isResumeUploadLabel(text)) continue;
    if (!fieldIsRequired(label, null)) continue;

    const select = selectControlForLabel(label);
    if (select) {
      if (!selectHasValue(select)) return false;
      continue;
    }

    const input = textInputForLabel(label);
    if (!input) continue;
    if (!(input.value ?? "").trim()) return false;
  }
  return true;
}

export function quickApplyFormValid(): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  return (
    fieldHasValue("First Name", root) &&
    fieldHasValue("Last Name", root) &&
    fieldHasValue("Email", root) &&
    requiredFieldsValid(root) &&
    consentCheckboxesValid(root) &&
    quickApplyResumeUploaded()
  );
}

export function hasSubmitApplicationButton(): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  const btn = buttonWithSpanText("Submit Application", root);
  return btn !== null && !btn.disabled;
}

export function clickSubmitApplicationButton(): boolean {
  const root = quickApplyRoot();
  if (!root) return false;
  const btn = buttonWithSpanText("Submit Application", root);
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}
