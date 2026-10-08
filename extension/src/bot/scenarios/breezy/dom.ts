// Breezy ATS ([org].breezy.hr) DOM helpers.

import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
  BotProfileDetail,
} from "../../types";
import {
  buildProfileValuesByName,
  BREEZY_PROFILE_FIELDS,
  isCurrentRole,
  isProfileInputName,
  pickDisabilityOption,
  pickGenderOption,
  pickRaceOption,
  pickVeteranOption,
  toIsoDate,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

function isNgHidden(el: Element | null): boolean {
  if (!el) return true;
  if (el.classList.contains("ng-hide")) return true;
  if (el.closest(".ng-hide")) return true;
  return false;
}

function triggerAngular(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  const angular = (
    window as unknown as {
      angular?: { element: (el: Element) => { triggerHandler: (e: string) => void } };
    }
  ).angular;
  if (!angular?.element) return;
  try {
    const jq = angular.element(el);
    jq.triggerHandler("input");
    jq.triggerHandler("change");
  } catch {
    /* ignore */
  }
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  triggerAngular(el);
}

// --- Description (job posting) ---------------------------------------------

/** Job posting page (`/p/[jobId]` without `/apply`). */
export function isJobDescriptionPage(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!/^[^.]+\.breezy\.hr$/i.test(parsed.hostname)) return false;
    return /^\/p\/[^/]+\/?$/i.test(parsed.pathname);
  } catch {
    return /[^/]+\.breezy\.hr\/p\/[^/?#]+\/?(?:[?#]|$)/i.test(url) && !/\/apply(?:\/|$)/i.test(url);
  }
}

/** Apply link on the job description page (`#description ul.actions a`). */
export function findDescriptionApplyLink(): HTMLAnchorElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("#description ul.actions a")
  );
  return (
    candidates.find((a) => {
      if (isNgHidden(a)) return false;
      const text = (a.textContent ?? "").replace(/\s+/g, " ").trim();
      return /apply/i.test(text);
    }) ??
    candidates.find((a) => !isNgHidden(a)) ??
    null
  );
}

export function hasDescriptionApplyLink(): boolean {
  return findDescriptionApplyLink() != null;
}

export function clickDescriptionApplyLink(): boolean {
  const link = findDescriptionApplyLink();
  if (!link) return false;
  link.click();
  return true;
}

/** Build `.../p/[jobId]/apply` from the current job URL (preserves query). */
export function buildApplyUrl(url: string = location.href): string | null {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!/^\/p\/[^/]+$/i.test(path)) {
      if (/^\/p\/[^/]+\/apply$/i.test(path)) return u.href;
      return null;
    }
    u.pathname = `${path}/apply`;
    return u.href;
  } catch {
    return null;
  }
}

/** Click Apply when present; otherwise navigate to `/apply`. */
export function goToApplyFromDescription(): boolean {
  if (clickDescriptionApplyLink()) return true;
  const applyUrl = buildApplyUrl();
  if (!applyUrl || applyUrl === location.href) return false;
  location.assign(applyUrl);
  return true;
}

// --- Form ------------------------------------------------------------------

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form[name='form']");
}

export function hasApplyForm(): boolean {
  if (hasAlreadyAppliedError()) return false;
  if (isClosedPage()) return false;
  if (hasApplySuccess()) return false;
  return getForm() != null && !isNgHidden(getForm());
}

/** `/p/[jobId]/apply/submitted` confirmation URL. */
export function isSubmittedUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    return /^\/p\/[^/]+\/apply\/submitted\/?$/i.test(parsed.pathname);
  } catch {
    return /\/p\/[^/?#]+\/apply\/submitted\/?/i.test(url);
  }
}

/**
 * Post-submit duplicate application error, e.g.
 * `<div ng-if="errorMessage">It looks like maybe you've already applied to this job?</div>`
 * Form remains mounted — detect this before treating the page as the form scene.
 */
export function hasAlreadyAppliedError(): boolean {
  const containers = Array.from(
    document.querySelectorAll<HTMLElement>(".application-container .error-container, .error-container")
  );
  for (const el of containers) {
    if (isNgHidden(el)) continue;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/already applied/i.test(text)) return true;
  }
  return false;
}

/** Visible `.confirmation-container` text, or null when hidden / absent. */
function visibleConfirmationText(): string | null {
  const container = document.querySelector<HTMLElement>(".confirmation-container");
  if (!container || isNgHidden(container)) return null;
  const confirmed = container.querySelector(".application-confirmed");
  return (confirmed?.textContent ?? container.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function hasApplySuccess(): boolean {
  if (isSubmittedUrl()) return true;
  if (hasAlreadyAppliedError()) return true;
  if (isClosedPage()) return false;

  const confirmation = visibleConfirmationText();
  if (confirmation) {
    if (/application submitted/i.test(confirmation) || /submitted successfully/i.test(confirmation)) {
      return true;
    }
  }

  // Live apply form → never success (confirmation copy can still exist under ng-hide).
  if (getForm() && !isNgHidden(getForm())) return false;

  const text = bodyText();
  return (
    /application submitted/i.test(text) ||
    /your application has been submitted successfully/i.test(text) ||
    /thank you for (your )?application/i.test(text)
  );
}

export function isSuccessPage(): boolean {
  return hasApplySuccess();
}

export function isClosedPage(): boolean {
  const confirmation = visibleConfirmationText();
  if (confirmation) {
    if (
      /position closed/i.test(confirmation) ||
      /no longer accepting candidates/i.test(confirmation) ||
      /no longer accepting applications/i.test(confirmation)
    ) {
      return true;
    }
  }

  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /no longer accepting candidates/i.test(text) ||
    /position closed/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isHoneypotInput(input: HTMLInputElement): boolean {
  if (input.closest(".apply-field-extra")) return true;
  if (input.tabIndex === -1 && input.closest('[aria-hidden="true"]')) return true;
  return /^hp_/i.test(input.name ?? "");
}

function precedingHeading(el: Element): HTMLElement | null {
  let node: Element | null = el.previousElementSibling;
  while (node) {
    if (node instanceof HTMLElement && /^H[1-6]$/i.test(node.tagName)) return node;
    node = node.previousElementSibling;
  }
  return (
    el.closest(
      ".section, .question, .multiplechoice, .desired-salary, .preferred-location"
    )?.querySelector("h3, h2") ?? null
  );
}

function headingLooksRequired(heading: Element | null): boolean {
  if (!heading) return false;
  if (heading.querySelector(".required:not(.ng-hide)")) return true;
  // Optional Breezy questions still render a hidden `*` span — ignore it.
  const visible = heading.cloneNode(true) as HTMLElement;
  visible.querySelectorAll(".ng-hide, [aria-hidden='true']").forEach((n) => n.remove());
  return /\*/.test(visible.textContent ?? "");
}

function controlIsRequired(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
  if (el.required) return true;
  if (el.getAttribute("required") != null) return true;
  if (el.getAttribute("ng-required") === "true") return true;
  return headingLooksRequired(precedingHeading(el));
}

function inputByName(name: string): HTMLInputElement | HTMLTextAreaElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLTextAreaElement>(`textarea[name="${CSS.escape(name)}"]`) ??
    form.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`)
  );
}

export function nativeInputHasValue(name: string): boolean {
  const input = inputByName(name);
  return (input?.value ?? "").trim().length > 0;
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

function resumeRequiredFlag(): boolean {
  const el = document.querySelector<HTMLInputElement>("#resume_required");
  if (!el) return true;
  return /^required$/i.test(el.value ?? "");
}

export function isResumeRequired(): boolean {
  return resumeRequiredFlag();
}

export function resumeInput(): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLInputElement>(`input[type="file"][name="${BREEZY_PROFILE_FIELDS.resume}"]`) ??
    form.querySelector<HTMLInputElement>("#main-attachment")
  );
}

function resumeUploading(): boolean {
  const form = getForm();
  if (!form) return false;
  if (form.querySelector(".progress-bar-container:not(.ng-hide)")) return true;
  const resumeBtn = form.querySelector(".button.resume");
  const text = (resumeBtn?.textContent ?? "").replace(/\s+/g, " ").trim();
  return /uploading resume/i.test(text);
}

/** Resume attached — UI shows Attached / paperclip filename, not still uploading. */
export function resumeUploadComplete(): boolean {
  if (resumeUploading()) return false;

  const form = getForm();
  if (!form) return false;

  const resumeBtn = form.querySelector(".button.resume");
  const btnText = (resumeBtn?.textContent ?? "").replace(/\s+/g, " ").trim();
  if (/^attached$/i.test(btnText) || /\battached\b/i.test(btnText)) return true;

  const paperclip = form.querySelector(".file-input-container a.bzyLinkColor .fa-paperclip");
  if (paperclip && !isNgHidden(paperclip.closest("a"))) return true;

  const input = resumeInput();
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) {
    if (input.classList.contains("ng-valid") || input.classList.contains("ng-valid-required")) {
      return true;
    }
  }

  return false;
}

export function resumeIsSatisfied(): boolean {
  if (!resumeRequiredFlag()) return true;
  return resumeUploadComplete();
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete() || resumeUploading()) return true;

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
    triggerAngular(input);
    return true;
  } catch {
    return false;
  }
}

/** Required named profile inputs present on the form. */
export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  for (const name of PROFILE_NAMES_IN_ORDER) {
    const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input[name="${CSS.escape(name)}"], textarea[name="${CSS.escape(name)}"]`
    );
    if (!input || isHoneypotInput(input as HTMLInputElement)) continue;
    if (!controlIsRequired(input)) continue;
    if (!names.includes(name)) names.push(name);
  }

  return names;
}

const PROFILE_NAMES_IN_ORDER = [
  BREEZY_PROFILE_FIELDS.name,
  BREEZY_PROFILE_FIELDS.email,
  BREEZY_PROFILE_FIELDS.phone,
  BREEZY_PROFILE_FIELDS.address,
] as const;

export type CustomQuestionControl = "radio" | "checkbox" | "textarea" | "text" | "select" | "video";

const VIDEO_WIDGET_SELECTOR = [
  "ziggeo",
  ".video-response",
  '[data-selector="video-recorder-container"]',
  ".ba-videorecorder-container",
  "ba-videorecorder-chooser",
  "ba-ziggeorecorder",
].join(", ");

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  name?: string;
}

function questionRootRequired(root: Element): boolean {
  const heading = root.querySelector("h3, h2");
  if (headingLooksRequired(heading)) return true;
  return Array.from(
    root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required || el.getAttribute("required") != null);
}

function isVideoQuestionBlock(container: Element): boolean {
  if (container.matches(VIDEO_WIDGET_SELECTOR)) return true;
  return container.querySelector(VIDEO_WIDGET_SELECTOR) != null;
}

/** File input for a questionnaire prompt (coding test, work sample), not the resume. */
function isQuestionnaireFileInput(input: HTMLInputElement): boolean {
  if (input.type !== "file") return false;
  if (input.id === "main-attachment") return false;
  if (input.name === BREEZY_PROFILE_FIELDS.resume) return false;
  return input.closest("li.question, .questionnaire-section") != null;
}

function questionnaireFileUploaded(root: Element): boolean {
  if (root.querySelector(".fa-paperclip")) return true;
  const input = root.querySelector<HTMLInputElement>('input[type="file"]');
  return (input?.files?.length ?? 0) > 0;
}

function detectControl(container: Element): CustomQuestionControl | null {
  if (isVideoQuestionBlock(container)) return "video";
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("select")) return "select";
  if (container.querySelector("textarea")) return "textarea";
  if (
    container.querySelector(
      'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])'
    )
  ) {
    return "text";
  }
  return null;
}

function primaryControlName(container: Element): string | null {
  const el =
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'textarea[name], select[name], input[type="radio"][name], input[type="checkbox"][name], input[name]:not([type="hidden"]):not([type="file"])'
    ) ?? null;
  return el?.name || null;
}

function questionLabel(root: Element): string {
  const heading = root.querySelector("h3, h2");
  return cleanLabelText(heading?.textContent ?? "");
}

interface BreezyQuestionnaireQuestion {
  text?: string;
  required?: boolean;
  type?: { id?: string };
}

interface BreezyQuestionnaireSection {
  questions?: BreezyQuestionnaireQuestion[];
}

function questionnaireLabelsByType(typeId: string): string[] {
  const el = document.querySelector<HTMLInputElement>("#questions");
  if (!el?.value?.trim()) return [];

  try {
    const sections = JSON.parse(el.value) as BreezyQuestionnaireSection[];
    if (!Array.isArray(sections)) return [];

    const labels: string[] = [];
    for (const section of sections) {
      for (const question of section.questions ?? []) {
        if (question.type?.id !== typeId || question.required !== true) continue;
        const label = cleanLabelText(question.text ?? "");
        if (label) labels.push(label);
      }
    }
    return labels;
  } catch {
    return [];
  }
}

/** Required Ziggeo / video questions from `#questions` JSON (covers widgets not yet classified). */
function requiredVideoLabelsFromQuestionnaireJson(): string[] {
  return questionnaireLabelsByType("video");
}

/** Required file-attachment questions from `#questions` JSON. */
function requiredFileLabelsFromQuestionnaireJson(): string[] {
  return questionnaireLabelsByType("file");
}

/** Required video questions the bot cannot satisfy. */
export function requiredVideoQuestionLabels(form: HTMLFormElement): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();

  const add = (label: string) => {
    const cleaned = cleanLabelText(label);
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    labels.push(cleaned);
  };

  for (const question of customQuestions(form)) {
    if (question.control === "video") add(question.label);
  }
  for (const label of requiredVideoLabelsFromQuestionnaireJson()) {
    add(label);
  }

  return labels;
}

function questionRoots(form: HTMLFormElement): HTMLElement[] {
  return Array.from(
    form.querySelectorAll<HTMLElement>("li.question, .questionnaire-section .question")
  );
}

function visibleQuestionRoot(form: HTMLFormElement, label: string): HTMLElement | null {
  for (const root of questionRoots(form)) {
    if (isNgHidden(root)) continue;
    if (root.closest('[data-section="eeoc"]')) continue;
    if (questionLabel(root) === label) return root;
  }
  return null;
}

/**
 * Required questionnaire file uploads on the current section.
 * Hidden later sections are ignored until Continue reaches them.
 * Already-attached files are ignored.
 */
export function requiredFileQuestionLabels(form: HTMLFormElement): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();

  const add = (label: string) => {
    const cleaned = cleanLabelText(label);
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    labels.push(cleaned);
  };

  for (const root of questionRoots(form)) {
    if (isNgHidden(root)) continue;
    if (root.closest('[data-section="eeoc"]')) continue;
    const input = root.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input || !isQuestionnaireFileInput(input)) continue;
    // Angular 1.2 marks every ng-required file input required. Trust the visible asterisk.
    if (!headingLooksRequired(root.querySelector("h3, h2"))) continue;
    if (questionnaireFileUploaded(root)) continue;
    add(questionLabel(root));
  }

  for (const label of requiredFileLabelsFromQuestionnaireJson()) {
    const root = visibleQuestionRoot(form, label);
    if (!root || questionnaireFileUploaded(root)) continue;
    add(label);
  }

  return labels;
}

function videoQuestionHasValue(block: Element): boolean {
  const response = block.classList.contains("video-response")
    ? block
    : block.querySelector(".video-response");
  if (response?.classList.contains("good")) return true;

  const player = block.querySelector("ba-ziggeoplayer");
  if (player && player.getAttribute("ba-if") === "true") return true;

  return false;
}

/** Required custom/posting questions (not profile, resume, or EEOC). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seenLabels = new Set<string>();
  const seenControlNames = new Set<string>();

  const roots = Array.from(
    form.querySelectorAll<HTMLElement>("li.question, .questionnaire-section .question")
  );

  for (const root of roots) {
    if (isNgHidden(root)) continue;
    if (root.closest('[data-section="eeoc"]')) continue;
    if (!questionRootRequired(root)) continue;

    const label = questionLabel(root);
    if (!label) continue;

    // File uploads are reported via requiredFileQuestionLabels, not answered as text.
    if (root.querySelector('input[type="file"]')) continue;

    const name = primaryControlName(root);
    if (name && isProfileInputName(name)) continue;
    if (name === BREEZY_PROFILE_FIELDS.resume) continue;

    const control = detectControl(root);
    if (!control) continue;

    if (seenLabels.has(label)) continue;
    seenLabels.add(label);
    if (name) seenControlNames.add(name);

    questions.push({
      id: label,
      label,
      control,
      element: root,
      name: name ?? undefined,
    });
  }

  // Every other required named control that isn't a specified profile field.
  for (const el of Array.from(
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'textarea[name], select[name], input[name]:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"])'
    )
  )) {
    if (isNgHidden(el)) continue;
    if (el.closest('[data-section="eeoc"]')) continue;
    // Already covered by questionnaire roots above.
    if (el.closest("li.question, .questionnaire-section .question")) continue;
    if (el instanceof HTMLInputElement && isHoneypotInput(el)) continue;

    const name = el.name;
    if (!name || isProfileInputName(name) || name === BREEZY_PROFILE_FIELDS.resume) continue;
    // Auto-handled / non-answer controls.
    if (/^smsConsent$/i.test(name) || /^salaryCurrency$/i.test(name)) continue;
    if (/^(ccpaAgreement|gdprAgreement)$/i.test(name)) continue;
    if (el instanceof HTMLSelectElement && el.classList.contains("salary-details")) continue;
    if (!controlIsRequired(el)) continue;

    const type = el instanceof HTMLSelectElement ? "select" : el.type;
    // One question per radio/checkbox group name.
    if ((type === "radio" || type === "checkbox") && seenControlNames.has(name)) continue;
    if (type !== "radio" && type !== "checkbox" && seenControlNames.has(name)) continue;

    const label = cleanLabelText(precedingHeading(el)?.textContent ?? name);
    if (!label || seenLabels.has(label)) continue;
    seenLabels.add(label);
    seenControlNames.add(name);

    let control: CustomQuestionControl;
    let element: Element;
    if (type === "radio") {
      control = "radio";
      element =
        el.closest(".section, .multiplechoice, li, fieldset") ?? el.parentElement ?? el;
    } else if (type === "checkbox") {
      control = "checkbox";
      element =
        el.closest(".section, .multiplechoice, .gdpr-accept, li, fieldset, label") ??
        el.parentElement ??
        el;
    } else if (el instanceof HTMLSelectElement) {
      control = "select";
      element =
        el.closest(".preferred-location, .section, .desired-salary, li") ??
        el.parentElement ??
        el;
    } else if (el instanceof HTMLTextAreaElement) {
      control = "textarea";
      element = el.closest(".section, li") ?? el.parentElement ?? el;
    } else {
      control = "text";
      element =
        el.closest(".section, .desired-salary, li") ?? el.parentElement ?? el;
    }

    questions.push({
      id: label,
      label,
      control,
      element,
      name,
    });
  }

  return questions;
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
  const el = container.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])'
  );
  return (el?.value ?? "").trim().length > 0;
}

export function selectHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;
  const opt = el.selectedOptions[0];
  if (!opt || isPlaceholderOption(opt)) return false;
  return true;
}

function isPlaceholderOption(o: HTMLOptionElement): boolean {
  const value = (o.value ?? "").trim();
  const text = (o.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!value && !text) return true;
  // Angular empty / ng-options placeholders: "?", "? undefined:undefined ?"
  if (/^\?/.test(value)) return true;
  if (/\?\s*undefined/i.test(value)) return true;
  if (/^select(\b|$)/i.test(text)) return true;
  return false;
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
  if (name === BREEZY_PROFILE_FIELDS.resume) return resumeUploadComplete();
  return nativeInputHasValue(name);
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

  const siblingLabel = input.parentElement?.querySelector(":scope > label");
  if (siblingLabel) {
    const text = (siblingLabel.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text;
  }

  // Breezy checkboxes: <li class="option"><input><span>Label</span></li>
  const siblingSpan = input.parentElement?.querySelector(":scope > span");
  if (siblingSpan) {
    const text = (siblingSpan.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text;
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
    .filter((o) => !isPlaceholderOption(o))
    .map((o) => (o.textContent ?? o.value).replace(/\s+/g, " ").trim())
    .filter(Boolean);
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
  if (!match.checked) {
    match.click();
    triggerAngular(match);
  }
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
    if (match && !match.checked) {
      match.click();
      triggerAngular(match);
    }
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

export function fillTextInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textInputHasValue(container)) {
    ensureSalaryPeriodDefault(container);
    return true;
  }

  const el = container.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"]):not([type="date"])'
  );
  if (!el) return false;

  setNativeValue(el, value.trim());
  const ok = textInputHasValue(container);
  if (ok) ensureSalaryPeriodDefault(container);
  return ok;
}

/** When Desired Salary is required, default period to Yearly if unset. */
export function ensureSalaryPeriodDefault(container?: Element | null): void {
  const form = getForm();
  const scope = container ?? form?.querySelector(".desired-salary") ?? form;
  if (!scope) return;

  const select =
    scope.querySelector<HTMLSelectElement>("select.salary-details") ??
    scope.closest(".desired-salary")?.querySelector<HTMLSelectElement>("select.salary-details") ??
    form?.querySelector<HTMLSelectElement>(".desired-salary select.salary-details");
  if (!select || isNgHidden(select)) return;
  if (!select.required && select.getAttribute("required") == null) return;
  if ((select.value ?? "").trim()) return;

  const yearly =
    Array.from(select.options).find((o) => /yearly/i.test(o.value) || /yearly/i.test(o.textContent ?? "")) ??
    select.options[select.options.length - 1];
  if (!yearly) return;
  select.value = yearly.value;
  triggerAngular(select);
}

export function fillSelectInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;

  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;

  if (selectHasValue(container)) {
    const current = el.selectedOptions[0];
    const currentText = normalizeChoice(current?.textContent ?? el.value);
    if (currentText === normalizeChoice(value) || normalizeChoice(el.value) === normalizeChoice(value)) {
      return true;
    }
  }

  const wanted = normalizeChoice(value);
  const options = Array.from(el.options).filter((o) => !isPlaceholderOption(o));
  const match =
    options.find((o) => normalizeChoice(o.value) === wanted) ??
    options.find((o) => {
      const text = normalizeChoice(o.textContent ?? "");
      return text === wanted || text.includes(wanted) || wanted.includes(text);
    });
  if (!match) return false;

  el.value = match.value;
  match.selected = true;
  // AngularJS ng-options / ng-model need a proper change cycle.
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  triggerAngular(el);

  // Force ng-model when Angular is present.
  try {
    const angular = (
      window as unknown as {
        angular?: {
          element: (el: Element) => {
            controller?: (name: string) =>
              | { $setViewValue?: (v: unknown) => void; $render?: () => void }
              | undefined;
            scope?: () => { $apply?: (fn?: () => void) => void } | undefined;
          };
        };
      }
    ).angular;
    if (angular?.element) {
      const jq = angular.element(el);
      const ngModel = jq.controller?.("ngModel");
      const hasNgOptions =
        el.hasAttribute("ng-options") || el.hasAttribute("data-ng-options");
      if (ngModel?.$setViewValue) {
        // ng-options maps option values (indices) via the change handler — don't
        // push the raw "0"/"1" string as the model (it expects the location object).
        if (!hasNgOptions) {
          ngModel.$setViewValue(match.value);
          ngModel.$render?.();
        }
        jq.scope?.()?.$apply?.();
      } else {
        jq.scope?.()?.$apply?.();
      }
    }
  } catch {
    /* ignore */
  }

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

// --- Work history / Education ----------------------------------------------

function headingMatching(headingRe: RegExp): HTMLElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    Array.from(form.querySelectorAll<HTMLElement>("h2, h3")).find((h) =>
      headingRe.test(cleanLabelText(h.textContent ?? ""))
    ) ?? null
  );
}

/** `<ul>` of `li.experience` that follows a Work History / Education heading. */
function experienceListAfterHeading(headingRe: RegExp): HTMLUListElement | null {
  const heading = headingMatching(headingRe);
  if (!heading) return null;

  const start = heading.closest(".section-header") ?? heading;
  let sibling: Element | null = start.nextElementSibling;
  while (sibling) {
    if (sibling instanceof HTMLUListElement) return sibling;
    const nested = sibling.querySelector(":scope > ul");
    if (nested instanceof HTMLUListElement && nested.querySelector(":scope > li.experience")) {
      return nested;
    }
    // Stop at the next section header so we don't leak into Education / Summary.
    if (sibling.matches(".section-header") || sibling.querySelector(":scope > h2, :scope > h3")) {
      break;
    }
    sibling = sibling.nextElementSibling;
  }
  return null;
}

function experienceEntriesFromList(list: HTMLUListElement | null): HTMLElement[] {
  if (!list) return [];
  return Array.from(list.querySelectorAll<HTMLElement>(":scope > li.experience")).filter(
    (li) => !isNgHidden(li)
  );
}

function findAddLinkNearList(list: HTMLUListElement | null, textRe: RegExp): HTMLAnchorElement | null {
  if (!list) return null;
  const footer = list.nextElementSibling;
  if (footer?.matches(".section-footer")) {
    const link = Array.from(footer.querySelectorAll<HTMLAnchorElement>("a")).find((a) =>
      textRe.test((a.textContent ?? "").replace(/\s+/g, " ").trim())
    );
    if (link) return link;
  }
  const parent = list.parentElement;
  if (!parent) return null;
  return (
    Array.from(parent.querySelectorAll<HTMLAnchorElement>("a.bzyLinkColor, .section-footer a")).find(
      (a) => textRe.test((a.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ?? null
  );
}

function controlEmpty(el: HTMLInputElement | HTMLTextAreaElement | null): boolean {
  return !el || !(el.value ?? "").trim();
}

function fillIfEmpty(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  value: string | undefined
): void {
  if (!el || !value?.trim()) return;
  if (!controlEmpty(el)) return;
  setNativeValue(el, value.trim());
}

function fillDateIfEmpty(el: HTMLInputElement | null, dateStr: string | undefined): void {
  if (!el || el.type !== "date") return;
  if (!controlEmpty(el)) return;
  const iso = toIsoDate(dateStr);
  if (!iso) return;
  setNativeValue(el, iso);
}

function fillWorkEntry(li: HTMLElement, exp: BotExperienceItem): void {
  const inputs = Array.from(li.querySelectorAll<HTMLInputElement>("input"));
  const company = inputs.find((i) => /company/i.test(i.placeholder ?? "")) ?? inputs[0] ?? null;
  const title =
    inputs.find((i) => /title/i.test(i.placeholder ?? "")) ??
    inputs.find((i) => i !== company && i.type === "text") ??
    null;
  const dates = inputs.filter((i) => i.type === "date");
  const summary = li.querySelector<HTMLTextAreaElement>("textarea");

  fillIfEmpty(company, exp.company);
  fillIfEmpty(title, exp.title);
  fillIfEmpty(summary, (exp.descriptionLines ?? []).join("\n").trim() || undefined);
  fillDateIfEmpty(dates[0] ?? null, exp.startDate);
  if (!isCurrentRole(exp.endDate)) {
    fillDateIfEmpty(dates[1] ?? null, exp.endDate);
  }
}

function fillEducationEntry(li: HTMLElement, edu: BotEducationItem): void {
  const inputs = Array.from(li.querySelectorAll<HTMLInputElement>("input"));
  const school = inputs.find((i) => /school/i.test(i.placeholder ?? "")) ?? inputs[0] ?? null;
  const field =
    inputs.find((i) => /field of study|major/i.test(i.placeholder ?? "")) ??
    inputs.find((i) => i !== school && i.type === "text") ??
    null;
  const dates = inputs.filter((i) => i.type === "date");
  const summary = li.querySelector<HTMLTextAreaElement>("textarea");

  fillIfEmpty(school, edu.school);
  fillIfEmpty(field, edu.major?.trim() || edu.degree?.trim());
  if (edu.major?.trim() && edu.degree?.trim()) {
    fillIfEmpty(summary, edu.degree.trim());
  }
  fillDateIfEmpty(dates[0] ?? null, edu.startDate);
  if (!isCurrentRole(edu.endDate)) {
    fillDateIfEmpty(dates[1] ?? null, edu.endDate);
  }
}

async function ensureEntryCount(
  list: HTMLUListElement | null,
  needed: number,
  addTextRe: RegExp
): Promise<HTMLElement[]> {
  let entries = experienceEntriesFromList(list);
  let guard = 0;
  while (list && entries.length < needed && guard < needed + 3) {
    const add = findAddLinkNearList(list, addTextRe);
    if (!add) break;
    add.click();
    await sleep(300);
    entries = experienceEntriesFromList(list);
    guard++;
  }
  return entries;
}

function experienceSummaryText(resume: BotApplicationResume): string {
  const direct = resume.summary?.trim();
  if (direct) return direct;

  const bullets: string[] = [];
  for (const exp of resume.experience ?? []) {
    for (const line of exp.descriptionLines ?? []) {
      const t = line.trim();
      if (t) bullets.push(t);
    }
  }
  return bullets.join("\n").trim();
}

function fillExperienceSummaryFromResume(resume: BotApplicationResume): void {
  const form = getForm();
  const ta = form?.querySelector<HTMLTextAreaElement>('textarea[name="cSummary"]');
  if (!ta) return;
  fillIfEmpty(ta, experienceSummaryText(resume) || undefined);
}

/**
 * After resume parse, Breezy often creates empty/partial work & education rows.
 * Fill any still-empty fields from applicationResume (by index), plus Experience Summary.
 */
export async function fillWorkAndEducationFromResume(
  resume: BotApplicationResume | null | undefined
): Promise<void> {
  if (!resume) return;

  const experiences = (resume.experience ?? []).filter(
    (e) => e.company?.trim() || e.title?.trim()
  );
  const educations = (resume.education ?? []).filter(
    (e) => e.school?.trim() || e.degree?.trim() || e.major?.trim()
  );

  if (experiences.length > 0) {
    const list = experienceListAfterHeading(/^work history$/i);
    const entries = await ensureEntryCount(list, experiences.length, /add position/i);
    for (let i = 0; i < experiences.length; i++) {
      const li = entries[i];
      if (li) fillWorkEntry(li, experiences[i]);
    }
  }

  if (educations.length > 0) {
    const list = experienceListAfterHeading(/^education$/i);
    const entries = await ensureEntryCount(list, educations.length, /add education/i);
    for (let i = 0; i < educations.length; i++) {
      const li = entries[i];
      if (li) fillEducationEntry(li, educations[i]);
    }
  }

  fillExperienceSummaryFromResume(resume);
}

// --- EEOC ------------------------------------------------------------------

export function getEeocSection(): HTMLElement | null {
  const form = getForm();
  if (!form) return null;
  const section = form.querySelector<HTMLElement>('[data-section="eeoc"]');
  if (!section || isNgHidden(section)) return null;
  return section;
}

function eeocRadioGroup(
  section: Element,
  name: string
): { container: Element; inputs: HTMLInputElement[] } | null {
  const inputs = Array.from(
    section.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`)
  ).filter((i) => !isNgHidden(i));
  if (inputs.length === 0) return null;
  const container =
    inputs[0].closest("li.question, .multiplechoice, ul") ?? inputs[0].parentElement ?? section;
  return { container, inputs };
}

function eeocGroupHasValue(inputs: HTMLInputElement[]): boolean {
  return inputs.some((i) => i.checked);
}

function fillEeocGroup(
  section: Element,
  name: string,
  pick: (options: string[]) => string
): boolean {
  const group = eeocRadioGroup(section, name);
  if (!group) return true;
  if (eeocGroupHasValue(group.inputs)) return true;

  const options = group.inputs.map((i) => radioOptionLabel(i) || i.value).filter(Boolean);
  const choice = pick(options);
  if (!choice) return false;
  return fillRadio(group.container, choice);
}

/** Template-fill EEOC radios when the section is present. */
export function fillEeocSection(): void {
  const section = getEeocSection();
  if (!section) return;

  fillEeocGroup(section, "race_ethnicity", pickRaceOption);
  fillEeocGroup(section, "gender", pickGenderOption);
  fillEeocGroup(section, "eeoc.veteran_status", pickVeteranOption);
  fillEeocGroup(section, "eeoc.disability_status", pickDisabilityOption);
}

export function eeocSectionComplete(): boolean {
  const section = getEeocSection();
  if (!section) return true;

  const names = ["race_ethnicity", "gender", "eeoc.veteran_status", "eeoc.disability_status"];
  for (const name of names) {
    const group = eeocRadioGroup(section, name);
    if (!group) continue;
    if (!eeocGroupHasValue(group.inputs)) return false;
  }
  return true;
}

// --- CCPA / GDPR consent ------------------------------------------------------

function requiredConsentCheckboxes(): HTMLInputElement[] {
  const form = getForm();
  if (!form) return [];
  return Array.from(
    form.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"][name="ccpaAgreement"], input[type="checkbox"][name="gdprAgreement"], .gdpr-accept input[type="checkbox"]'
    )
  ).filter((el) => !isNgHidden(el) && controlIsRequired(el));
}

/** Check visible required CCPA/GDPR consent boxes. */
export function fillConsentSection(): void {
  for (const box of requiredConsentCheckboxes()) {
    if (box.checked) continue;
    box.click();
    triggerAngular(box);
  }
}

export function consentSectionComplete(): boolean {
  return requiredConsentCheckboxes().every((box) => box.checked);
}

// --- Continue / Submit ------------------------------------------------------

function buttonIsUsable(btn: HTMLButtonElement | null): btn is HTMLButtonElement {
  return btn != null && !btn.disabled && !isNgHidden(btn);
}

function findContinueButton(): HTMLButtonElement | null {
  const form = getForm();
  if (!form) return null;
  const btn =
    form.querySelector<HTMLButtonElement>('button[ng-click="nextSection()"]') ??
    Array.from(form.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /^\s*continue\s*$/i.test((b.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ??
    null;
  return buttonIsUsable(btn) ? btn : null;
}

function findSubmitButton(): HTMLButtonElement | null {
  const form = getForm();
  if (!form) return null;
  const btn =
    form.querySelector<HTMLButtonElement>('button[ng-click="apply()"]') ??
    Array.from(form.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /submit application/i.test(b.textContent ?? "")
    ) ??
    null;
  return buttonIsUsable(btn) ? btn : null;
}

/** Multi-step Breezy forms show Continue until the last section. */
export function isContinueButtonEnabled(): boolean {
  return findContinueButton() != null;
}

export function clickContinue(): boolean {
  const btn = findContinueButton();
  if (!btn) return false;
  btn.click();
  return true;
}

export function clickSubmit(): boolean {
  const btn = findSubmitButton();
  if (!btn) return false;
  btn.click();
  return true;
}

export function isSubmitButtonEnabled(): boolean {
  return findSubmitButton() != null;
}
