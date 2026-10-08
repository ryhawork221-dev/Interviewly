// Recruitee ATS ([org].recruitee.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesByName,
  isProfileInputName,
  RECRUITEE_PROFILE_FIELDS,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Recruitee keeps Apply / success / already-applied panels in the DOM with
 * `hidden` on inactive `role="tabpanel"` nodes — ignore those.
 */
function isElementVisible(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.closest("[hidden]")) return false;
  if (el.closest('[aria-hidden="true"]')) return false;
  if (el.closest("[inert]")) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return true;
}

// --- Description (job posting) ---------------------------------------------

/** Job posting page (`/o/[jobId]` without `/c/...`). */
export function isJobDescriptionPage(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    return /^\/o\/[^/]+\/?$/i.test(parsed.pathname);
  } catch {
    return /\/o\/[^/?#]+\/?(?:[?#]|$)/i.test(url) && !/\/c\//i.test(url);
  }
}

export function findApplyButton(): HTMLButtonElement | null {
  const candidates = [
    document.querySelector<HTMLButtonElement>("button[data-cy='apply-button']"),
    document.querySelector<HTMLButtonElement>("button[data-cy='apply-button-nav']"),
  ];
  return candidates.find((btn) => isElementVisible(btn)) ?? null;
}

export function hasApplyButton(): boolean {
  return findApplyButton() != null;
}

export function clickApplyButton(): boolean {
  const btn = findApplyButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** Build `.../o/[jobId]/c/new` from the current job URL (preserves query). */
export function buildApplyUrl(url: string = location.href): string | null {
  try {
    const u = new URL(url);
    const match = u.pathname.match(/^(\/o\/[^/]+)(?:\/c\/new)?\/?$/i);
    if (!match) return null;
    u.pathname = `${match[1]}/c/new`;
    return u.href;
  } catch {
    return null;
  }
}

/** Click Apply when present; otherwise navigate to `/c/new`. */
export function goToApplyFromDescription(): boolean {
  if (clickApplyButton()) return true;
  const applyUrl = buildApplyUrl();
  if (!applyUrl || applyUrl === location.href) return false;
  location.assign(applyUrl);
  return true;
}

// --- Form ------------------------------------------------------------------

export function getForm(): HTMLFormElement | null {
  const form = document.querySelector<HTMLFormElement>("form#offer-application-form");
  return isElementVisible(form) ? form : null;
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  if (isClosedPage()) return false;
  return getForm() != null;
}

/**
 * Post-submit confirmation (or already-applied), only when its tab panel is shown:
 * `<div aria-live="assertive"><h3>All done!</h3>…</div>`
 */
export function hasApplySuccess(): boolean {
  const banners = Array.from(
    document.querySelectorAll<HTMLElement>('div[aria-live="assertive"]')
  );
  return banners.some((el) => {
    if (!isElementVisible(el)) return false;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return (
      /all done!?/i.test(text) ||
      /application has been successfully submitted/i.test(text) ||
      /already applied/i.test(text)
    );
  });
}

export function isSuccessPage(): boolean {
  return hasApplySuccess();
}

/** Recruitee JobNotFound page — offer slug is gone but `/o/[slug]/c/new` still loads. */
export function isJobNotFoundPage(): boolean {
  const text = bodyText();
  if (
    /we couldn.?t find this job/i.test(text) ||
    /this job doesn.?t exist(?: or was removed)?/i.test(text)
  ) {
    return true;
  }

  const root = document.querySelector("[data-component='PublicApp'][data-props]");
  const raw = root?.getAttribute("data-props");
  if (!raw) return false;
  try {
    const props = JSON.parse(raw) as { page?: { type?: string } };
    return props.page?.type === "job_not_found";
  } catch {
    return false;
  }
}

export function isClosedPage(): boolean {
  if (isJobNotFoundPage()) return true;
  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text) ||
    /offer (is )?(closed|not found)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function controlIsRequired(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
  if (el.required) return true;
  if (el.getAttribute("required") != null) return true;

  const id = el.id;
  if (id) {
    const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label && /\*/.test(label.textContent ?? "")) return true;
  }

  const section = el.closest("section, fieldset, div");
  const nearbyLabel = section?.querySelector("label");
  return nearbyLabel != null && /\*/.test(nearbyLabel.textContent ?? "");
}

function inputByName(name: string): HTMLInputElement | HTMLTextAreaElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLTextAreaElement>(`textarea[name="${CSS.escape(name)}"]`) ??
    form.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`)
  );
}

/** PhoneInput seeds `+1` — treat dial-code-only as empty. */
function phoneHasSubscriberNumber(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length <= 1) return false;
  if (digits.startsWith("1")) return digits.length >= 11;
  return digits.length >= 10;
}

export function nativeInputHasValue(name: string): boolean {
  const input = inputByName(name);
  const value = (input?.value ?? "").trim();
  if (!value) return false;
  if (name === RECRUITEE_PROFILE_FIELDS.phone) return phoneHasSubscriberNumber(value);
  return true;
}

export function fillTextInputByName(name: string, value: string): boolean {
  if (!value.trim()) return false;
  if (nativeInputHasValue(name)) return true;

  const input = inputByName(name);
  if (!input) return false;

  setNativeValue(input, value.trim());
  return nativeInputHasValue(name);
}

// --- Resume ----------------------------------------------------------------

export function isResumeRequired(): boolean {
  const input = resumeInput();
  if (!input) return false;
  return controlIsRequired(input);
}

export function resumeInput(): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector<HTMLInputElement>(
    `input[type="file"][name="${RECRUITEE_PROFILE_FIELDS.resume}"]`
  );
}

function resumeFieldContainer(): Element | null {
  const input = resumeInput();
  if (!input) return null;
  return input.closest("section") ?? input.parentElement;
}

/** Resume attached — filename chip + Remove button replace the drop zone. */
export function resumeUploadComplete(): boolean {
  const container = resumeFieldContainer();
  if (!container) return false;

  if (container.querySelector('button[aria-label="Remove"]')) return true;

  const input = resumeInput();
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;

  // Filename chip: <div title="1.pdf">1.pdf</div>
  const chip = Array.from(container.querySelectorAll<HTMLElement>("div[title]")).find((el) => {
    const title = (el.getAttribute("title") ?? "").trim();
    return title.length > 0 && !/upload/i.test(title);
  });
  return chip != null;
}

export function resumeIsSatisfied(): boolean {
  if (!isResumeRequired()) return true;
  return resumeUploadComplete();
}

function attachFileToInput(
  input: HTMLInputElement | null,
  dataBase64: string,
  filename: string,
  fallbackName: string
): boolean {
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || fallbackName, { type: "application/pdf" });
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

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete()) return true;
  return attachFileToInput(resumeInput(), dataBase64, filename, "resume.pdf");
}

// --- Cover letter ----------------------------------------------------------

export function coverLetterFileInput(): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector<HTMLInputElement>(
    `input[type="file"][name="${RECRUITEE_PROFILE_FIELDS.coverLetter}"]`
  );
}

export function coverLetterTextarea(): HTMLTextAreaElement | null {
  const form = getForm();
  if (!form) return null;
  const byName = form.querySelector<HTMLTextAreaElement>(
    'textarea[name="candidate.coverLetter"], textarea[name="candidate.cover_letter"], textarea[name^="candidate.coverLetter"]'
  );
  if (byName) return byName;
  const section = form
    .querySelector("[data-cy='cover-letter-switch-button']")
    ?.closest("section");
  return section?.querySelector<HTMLTextAreaElement>("textarea") ?? null;
}

function coverLetterSection(): Element | null {
  const file = coverLetterFileInput();
  if (file) return file.closest("section") ?? file.parentElement;
  const textarea = coverLetterTextarea();
  if (textarea) return textarea.closest("section") ?? textarea.parentElement;
  const form = getForm();
  const switchBtn = form?.querySelector("[data-cy='cover-letter-switch-button']");
  return switchBtn?.closest("section") ?? null;
}

export function isCoverLetterRequired(): boolean {
  const input = coverLetterFileInput();
  if (input && controlIsRequired(input)) return true;
  const textarea = coverLetterTextarea();
  if (textarea && controlIsRequired(textarea)) return true;
  const section = coverLetterSection();
  if (!section) return false;
  const heading = section.querySelector(":scope > label, label, legend");
  const text = heading?.textContent ?? "";
  return /\*/.test(text) && /cover\s*letter/i.test(text);
}

function fileFieldUploadComplete(
  container: Element | null,
  input: HTMLInputElement | null
): boolean {
  if (container?.querySelector('button[aria-label="Remove"]')) return true;
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;
  if (!container) return false;
  return Array.from(container.querySelectorAll<HTMLElement>("div[title]")).some((el) => {
    const title = (el.getAttribute("title") ?? "").trim();
    return title.length > 0 && !/upload/i.test(title);
  });
}

export function coverLetterUploadComplete(): boolean {
  return fileFieldUploadComplete(coverLetterSection(), coverLetterFileInput());
}

function coverLetterTextHasValue(): boolean {
  return (coverLetterTextarea()?.value ?? "").trim().length > 0;
}

export function coverLetterIsSatisfied(): boolean {
  if (!isCoverLetterRequired()) return true;
  return coverLetterUploadComplete() || coverLetterTextHasValue();
}

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  if (coverLetterUploadComplete()) return true;
  return attachFileToInput(coverLetterFileInput(), dataBase64, filename, "cover letter.pdf");
}

export function fillCoverLetterText(value: string): boolean {
  if (!value.trim()) return false;
  if (coverLetterTextHasValue()) return true;

  let textarea = coverLetterTextarea();
  if (!textarea) {
    const form = getForm();
    const switchBtn = form?.querySelector<HTMLButtonElement>(
      "[data-cy='cover-letter-switch-button']"
    );
    switchBtn?.click();
    textarea = coverLetterTextarea();
  }
  if (!textarea) return false;

  setNativeValue(textarea, value.trim());
  return coverLetterTextHasValue();
}

const PROFILE_NAMES_IN_ORDER = [
  RECRUITEE_PROFILE_FIELDS.name,
  RECRUITEE_PROFILE_FIELDS.email,
  RECRUITEE_PROFILE_FIELDS.phone,
] as const;

/** Required named profile inputs present on the form. */
export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  for (const name of PROFILE_NAMES_IN_ORDER) {
    const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input[name="${CSS.escape(name)}"], textarea[name="${CSS.escape(name)}"]`
    );
    if (!input) continue;
    if (!controlIsRequired(input)) continue;
    if (!names.includes(name)) names.push(name);
  }

  return names;
}

export type CustomQuestionControl = "radio" | "checkbox" | "textarea" | "text" | "select" | "video";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  name?: string;
}

const VISIBLE_TEXT_INPUT_SELECTOR =
  'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"]):not([type="button"]):not([aria-hidden="true"])';

function detectControl(container: Element): CustomQuestionControl | null {
  if (
    container.querySelector(
      '[data-selector="video-recorder-container"], .ba-videorecorder-container, ba-videorecorder-chooser'
    )
  ) {
    return "video";
  }
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("select")) return "select";
  if (container.querySelector("textarea")) return "textarea";
  if (container.querySelector(VISIBLE_TEXT_INPUT_SELECTOR)) return "text";
  return null;
}

function openQuestionBlocks(form: HTMLFormElement): HTMLElement[] {
  return Array.from(
    form.querySelectorAll<HTMLInputElement>(
      'input[type="hidden"][name*="openQuestionAnswers"][name$=".openQuestionId"]'
    )
  )
    .map((el) => el.parentElement)
    .filter((el): el is HTMLElement => el instanceof HTMLElement);
}

function openQuestionIdValue(block: Element): string {
  const hidden = block.querySelector<HTMLInputElement>(
    'input[type="hidden"][name*="openQuestionAnswers"][name$=".openQuestionId"]'
  );
  return (hidden?.value ?? "").trim();
}

function labelledByText(el: Element): string {
  const labelledBy = el.getAttribute("aria-labelledby");
  if (!labelledBy) return "";
  return labelledBy
    .split(/\s+/)
    .map((id) => cleanLabelText(document.getElementById(id)?.textContent ?? ""))
    .filter(Boolean)
    .join(" ");
}

function openQuestionLabel(block: Element): string {
  const legend = block.querySelector("fieldset legend, legend");
  if (legend) {
    const text = cleanLabelText(legend.textContent ?? "");
    if (text) return text;
  }

  const label = block.querySelector("label");
  if (label) {
    const text = cleanLabelText(label.textContent ?? "");
    if (text) return text;
  }

  // Legal agreements: checkbox labelled via aria-labelledby → consent paragraph (no <label>).
  const checkbox = block.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox) {
    const byAria = labelledByText(checkbox);
    if (byAria) return byAria;
  }

  const paragraph = block.querySelector("p");
  return cleanLabelText(paragraph?.textContent ?? "");
}

/** Single required checkbox (e.g. Legal Agreements) — auto-check without Q&A. */
export function isSingleCheckboxQuestion(question: CustomQuestion): boolean {
  if (question.control !== "checkbox") return false;
  return question.element.querySelectorAll('input[type="checkbox"]').length === 1;
}

export function checkSingleCheckbox(container: Element): boolean {
  const input = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) return false;
  if (!input.checked) input.click();
  return input.checked;
}

function openQuestionIsRequired(block: Element): boolean {
  for (const el of Array.from(block.querySelectorAll("label, legend"))) {
    if (/\*/.test(el.textContent ?? "")) return true;
  }

  for (const el of Array.from(
    block.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input:not([type='hidden']), textarea, select"
    )
  )) {
    if (el.getAttribute("aria-hidden") === "true") continue;
    if (el.closest('[aria-hidden="true"]') && el.type !== "checkbox" && el.type !== "radio") {
      continue;
    }
    if (el.required || el.getAttribute("required") != null) return true;
  }

  return false;
}

function openQuestionPrimaryName(block: Element): string | undefined {
  const el =
    block.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'textarea[name], select[name], input[type="radio"][name], input[type="checkbox"][name], input[name]:not([type="hidden"]):not([type="file"])'
    ) ?? null;
  return el?.name || undefined;
}

function openQuestionRoot(block: Element): Element {
  const fieldset = block.querySelector("fieldset");
  if (fieldset) return fieldset;

  // Prefer a nested wrapper that hosts the control. Never use role=alert error
  // containers — for plain text/number questions those are often the only
  // `:scope > div`, which previously made fill/hasValue look at an empty root.
  for (const child of Array.from(block.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.getAttribute("role") === "alert") continue;
    if (child.tagName === "INPUT" || child.tagName === "LABEL" || child.tagName === "LEGEND") {
      continue;
    }
    if (child.querySelector("fieldset, input, textarea, select")) return child;
  }

  return block;
}

function isVideoQuestionBlock(block: Element): boolean {
  return (
    detectControl(block) === "video" ||
    block.querySelector(
      '[data-selector="video-recorder-container"], .ba-videorecorder-container, ba-videorecorder-chooser'
    ) != null
  );
}

function openQuestionFileUploaded(block: Element): boolean {
  const input = block.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) return false;
  if ((input.files?.length ?? 0) > 0) return true;
  if (block.querySelector('button[aria-label="Remove"]')) return true;
  return Array.from(block.querySelectorAll<HTMLElement>("div[title]")).some((el) => {
    const title = (el.getAttribute("title") ?? "").trim();
    return title.length > 0 && !/upload/i.test(title);
  });
}

/** Required open-question file uploads (proposals, extra documents) the bot cannot satisfy. */
export function requiredFileQuestionLabels(form: HTMLFormElement): string[] {
  const labels: string[] = [];
  for (const block of openQuestionBlocks(form)) {
    if (!openQuestionIsRequired(block)) continue;
    if (!block.querySelector('input[type="file"]')) continue;
    if (openQuestionFileUploaded(block)) continue;
    const label = openQuestionLabel(block);
    if (label) labels.push(label);
  }
  return labels;
}

/** Required video open-questions the bot cannot satisfy. */
export function requiredVideoQuestionLabels(form: HTMLFormElement): string[] {
  const labels: string[] = [];
  for (const block of openQuestionBlocks(form)) {
    if (!openQuestionIsRequired(block)) continue;
    if (!isVideoQuestionBlock(block)) continue;
    const label = openQuestionLabel(block);
    if (label) labels.push(label);
  }
  return labels;
}

function videoQuestionHasValue(block: Element): boolean {
  const token = block.querySelector<HTMLInputElement>(
    'input[aria-hidden="true"][required], input[aria-hidden="true"][name*="openQuestionAnswers"]'
  );
  return (token?.value ?? "").trim().length > 0;
}

/** Required custom/posting questions (not profile, resume, or cover letter). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seen = new Set<string>();

  for (const block of openQuestionBlocks(form)) {
    if (!openQuestionIsRequired(block)) continue;

    const label = openQuestionLabel(block);
    const qid = openQuestionIdValue(block);
    const id = qid ? `oq:${qid}` : label;
    if (!id || !label || seen.has(id) || seen.has(label)) continue;

    const root = openQuestionRoot(block);
    const control = detectControl(block) ?? detectControl(root);
    if (!control) continue;

    // Video is reported so make()/validate can fail clearly; not auto-filled.
    seen.add(id);
    seen.add(label);
    questions.push({
      id,
      label,
      control,
      element: root,
      name: openQuestionPrimaryName(block),
    });
  }

  // Fallback: required controls that are not open-question blocks.
  // Includes location pickers nested inside the open-questions segment
  // (`candidate.locations.value`) — those are not openQuestionAnswers.
  const controls = Array.from(
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  );

  for (const el of controls) {
    if (/openQuestionAnswers/i.test(el.name ?? "")) continue;

    const type = (el as HTMLInputElement).type?.toLowerCase?.() ?? "";
    if (type === "hidden" || type === "file" || type === "submit" || type === "button") continue;
    if (el.getAttribute("aria-hidden") === "true") continue;
    if (!controlIsRequired(el)) continue;

    const name = el.name ?? "";
    if (name && skipCustomName(name)) continue;

    if ((type === "radio" || type === "checkbox") && name) {
      if (seen.has(`name:${name}`)) continue;
      seen.add(`name:${name}`);
    }

    const root =
      el.closest("fieldset") ??
      el.closest("section") ??
      el.closest("div") ??
      el.parentElement ??
      el;

    const label = fallbackControlLabel(el, root, name);
    if (!label || seen.has(label)) continue;
    seen.add(label);

    const control = detectControl(root) ?? (el instanceof HTMLTextAreaElement ? "textarea" : "text");
    if (control === "video") continue;

    const id = name || label;
    if (seen.has(id)) continue;
    seen.add(id);

    questions.push({
      id,
      label,
      control,
      element: root,
      name: name || undefined,
    });
  }

  return questions;
}

/** Prefer fieldset legend for multi-option groups; option labels are not the question. */
function fallbackControlLabel(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  root: Element,
  name: string
): string {
  const type = (el as HTMLInputElement).type?.toLowerCase?.() ?? "";

  if (type === "radio" || type === "checkbox") {
    const selector = type === "radio" ? 'input[type="radio"]' : 'input[type="checkbox"]';
    const groupSize = root.querySelectorAll(selector).length;
    if (groupSize > 1) {
      const legend = cleanLabelText(root.querySelector("legend")?.textContent ?? "");
      if (legend) return legend;

      const section = el.closest("section");
      const sectionLabel = section?.querySelector(":scope > label");
      const sectionText = cleanLabelText(sectionLabel?.textContent ?? "");
      if (sectionText) return sectionText;
    }
  }

  if (el.id) {
    const forLabel = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const text = cleanLabelText(forLabel?.textContent ?? "");
    if (text) return text;
  }

  return (
    cleanLabelText(root.querySelector("label, legend")?.textContent ?? "") ||
    cleanLabelText(name) ||
    name
  );
}

function skipCustomName(name: string): boolean {
  if (isProfileInputName(name)) return true;
  if (name === RECRUITEE_PROFILE_FIELDS.resume) return true;
  if (/^candidate\.coverLetter/i.test(name)) return true;
  if (/captcha/i.test(name)) return true;
  return false;
}

export function radioHasValue(container: Element): boolean {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function checkboxGroupHasValue(container: Element): boolean {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => input.checked
  );
}

export function textareaHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  return (el?.value ?? "").trim().length > 0;
}

export function textInputHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  if (!el) return false;
  const value = (el.value ?? "").trim();
  if (!value) return false;
  if (el.name === RECRUITEE_PROFILE_FIELDS.phone || el.type === "tel") {
    return phoneHasSubscriberNumber(value);
  }
  return true;
}

export function selectHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;
  const opt = el.selectedOptions[0];
  if (!opt) return false;
  const text = (opt.textContent ?? "").replace(/\s+/g, " ").trim();
  const value = (opt.value ?? "").trim();
  if (!value && !text) return true;
  if (/^select(\b|$)/i.test(text)) return false;
  return Boolean(value || text);
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    case "select":
      return selectHasValue(question.element);
    case "video":
      return videoQuestionHasValue(question.element);
    default:
      return textInputHasValue(question.element);
  }
}

export function fieldIsFilledByName(name: string): boolean {
  if (name === RECRUITEE_PROFILE_FIELDS.resume) return resumeUploadComplete();
  return nativeInputHasValue(name);
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function radioOptionLabel(input: HTMLInputElement): string {
  const parentLabel = input.closest("label");
  if (parentLabel) {
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input").forEach((n) => n.remove());
    const text = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text;
  }

  if (input.id) {
    const forLabel = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    if (forLabel) {
      const text = (forLabel.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) return text;
    }
  }

  return (input.value ?? "").trim();
}

export function extractRadioOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => radioOptionLabel(input) || input.value)
    .filter(Boolean);
}

export function extractCheckboxOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => radioOptionLabel(input) || input.value)
    .filter(Boolean);
}

export function extractSelectOptions(container: Element): string[] {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return [];
  return Array.from(el.options)
    .map((o) => (o.textContent ?? o.value).replace(/\s+/g, " ").trim())
    .filter((t) => t && !/^select(\b|$)/i.test(t));
}

export function fillRadio(container: Element, value: string): boolean {
  if (radioHasValue(container)) return true;

  const wanted = normalizeChoice(value);
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(radioOptionLabel(input));
      return label === wanted || label.includes(wanted) || wanted.includes(label);
    }) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function fillCheckboxGroup(container: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(radioOptionLabel(input));
        return label === choice || label.includes(choice) || choice.includes(label);
      });
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) =>
    inputs.some(
      (input) =>
        input.checked &&
        (normalizeChoice(input.value) === choice ||
          normalizeChoice(radioOptionLabel(input)).includes(choice))
    )
  );
}

export function fillTextareaInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textareaHasValue(container)) return true;

  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textareaHasValue(container);
}

function sanitizeNumberInputValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return trimmed;

  // Phone-like answers (e.g. "+1 415 795 7779") into type=number: keep digits only.
  const digitCount = (trimmed.match(/\d/g) ?? []).length;
  const phoneLike =
    /\+/.test(trimmed) ||
    /\(\d/.test(trimmed) ||
    (digitCount >= 7 && /\d[\d\s\-().]+\d/.test(trimmed));
  if (phoneLike) return trimmed.replace(/\D/g, "");

  // "5 years" / similar → first numeric token.
  return trimmed.match(/-?\d+(?:\.\d+)?/)?.[0] ?? "";
}

export function fillTextInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textInputHasValue(container)) return true;

  const el = container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  if (!el) return false;

  const nextValue = el.type === "number" ? sanitizeNumberInputValue(value) : value.trim();
  if (!nextValue) return false;

  setNativeValue(el, nextValue);
  return textInputHasValue(container);
}

export function fillSelectInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;

  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;

  const wanted = normalizeChoice(value);
  const options = Array.from(el.options);
  const match =
    options.find((o) => normalizeChoice(o.value) === wanted) ??
    options.find((o) => {
      const text = normalizeChoice(o.textContent ?? "");
      return text === wanted || text.includes(wanted) || wanted.includes(text);
    });
  if (!match) return false;

  el.value = match.value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return selectHasValue(container);
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileValuesByName(profile);
  const form = getForm();
  if (!form) return;

  for (const name of requiredProfileFieldNames(form)) {
    const value = values[name];
    if (!value) continue;
    fillTextInputByName(name, value);
  }
}

function findSubmitButton(): HTMLButtonElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLButtonElement>(
      'button[type="submit"][data-testid="submit-application-form-button"]'
    ) ?? form.querySelector<HTMLButtonElement>('button[type="submit"]')
  );
}

export function clickSubmit(): boolean {
  const btn = findSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function isSubmitButtonEnabled(): boolean {
  const btn = findSubmitButton();
  return btn != null && !btn.disabled;
}
