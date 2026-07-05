import type { BotFormField, BotProfileDetail } from "../../types";

const PROFILE_FIELD_LABELS = ["First Name", "Last Name", "Email", "Phone"] as const;

function isProfileFieldLabel(labelText: string): boolean {
  return PROFILE_FIELD_LABELS.some((prefix) => labelText.startsWith(prefix));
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
      "input.form-control.jd-form, input.jd-form[type='text'], input.jd-form[type='tel'], textarea.form-control.jd-form"
    ) ?? null
  );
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

function fieldIsRequired(label: Element, input: HTMLInputElement | HTMLTextAreaElement): boolean {
  return input.required || label.querySelector(".jd-text-red") !== null;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, data: value }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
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
    if (!text || isProfileFieldLabel(text)) continue;

    const input = textInputForLabel(label);
    if (!input || !fieldIsRequired(label, input)) continue;
    if ((input.value ?? "").trim()) continue;

    fields.push({
      id: text,
      label: text,
      type: "text",
      required: true,
      source: "question",
    });
  }
  return fields;
}

export function fillQuickApplyQuestions(answers: Record<string, string | string[]>): void {
  const root = quickApplyRoot();
  if (!root) return;

  for (const label of root.querySelectorAll("label.jd-label")) {
    const text = normalizedLabelText(label);
    if (!text || isProfileFieldLabel(text)) continue;

    const raw = answers[text];
    if (raw == null) continue;
    const value = (Array.isArray(raw) ? raw[0] : String(raw)).trim();
    if (!value) continue;

    const input = textInputForLabel(label);
    if (!input || (input.value ?? "").trim()) continue;
    setNativeValue(input, value);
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

function requiredTextFieldsValid(root: ParentNode): boolean {
  for (const label of root.querySelectorAll("label.jd-label")) {
    const input = textInputForLabel(label);
    if (!input || !fieldIsRequired(label, input)) continue;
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
    requiredTextFieldsValid(root) &&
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
