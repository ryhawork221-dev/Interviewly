// TrinetHire ATS (app.trinethire.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileFormValues,
  isProfileFieldId,
  pickDisabilityOption,
  pickEthnicityOption,
  pickGenderOption,
  pickVeteranOption,
  TRINETHIRE_PROFILE_FIELDS,
} from "./profileMap";

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return (
    document.querySelector<HTMLFormElement>("form#new_applicant") ??
    document.querySelector<HTMLFormElement>("form.new_applicant")
  );
}

export function hasApplyForm(): boolean {
  if (isSuccessPage() || isClosedPage()) return false;
  const form = getForm();
  if (!form) return false;
  return form.querySelector("#apply_candidate") != null;
}

/** Post-submit confirmation — `/…/jobs/[id]/thank_you` or thanks copy. */
export function isSuccessPage(url: string = location.href): boolean {
  try {
    if (/\/thank_you\/?$/i.test(new URL(url).pathname)) return true;
  } catch {
    if (/\/thank_you\/?(?:[?#]|$)/i.test(url)) return true;
  }

  const heading = document.querySelector("#container h3, .content.centered h3");
  if (heading && /thanks for applying!?/i.test(heading.textContent ?? "")) return true;

  const text = bodyText();
  return (
    /thanks for applying!?/i.test(text) ||
    /application has been successfully submitted/i.test(text) ||
    /thank you for (your )?applying/i.test(text) ||
    /your application has been received/i.test(text)
  );
}

/** Closed or inactive posting. */
export function isClosedPage(): boolean {
  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text) ||
    /this position is no longer available/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

// --- Resume ----------------------------------------------------------------

export function resumeInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>("#applicant_resumes_resume");
}

/** Filename shown after TrinetHire finishes processing the upload. */
export function resumeUploadComplete(): boolean {
  const nameEl = document.querySelector("#resume_file_name");
  const name = (nameEl?.textContent ?? "").replace(/\s+/g, " ").trim();
  if (name.length > 0) return true;
  return document.querySelector("#remove_resume") != null;
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete()) return true;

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

// --- Profile ---------------------------------------------------------------

function inputById(id: string): HTMLInputElement | HTMLTextAreaElement | null {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  return null;
}

export function fieldIsFilledById(id: string): boolean {
  if (id === TRINETHIRE_PROFILE_FIELDS.resume) return resumeUploadComplete();
  const el = inputById(id);
  return (el?.value ?? "").trim().length > 0;
}

export function fillTextInputById(id: string, value: string): boolean {
  if (!value.trim()) return false;
  if (fieldIsFilledById(id)) return true;

  const el = inputById(id);
  if (!el) return false;
  setNativeValue(el, value.trim());
  return fieldIsFilledById(id);
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileFormValues(profile);
  for (const [id, value] of Object.entries(values)) {
    fillTextInputById(id, value);
  }
}

/** Required profile inputs present on the form (excludes resume — always handled). */
export function requiredProfileFieldIds(form: HTMLFormElement): string[] {
  const ids: string[] = [];
  for (const id of [
    TRINETHIRE_PROFILE_FIELDS.firstName,
    TRINETHIRE_PROFILE_FIELDS.lastName,
    TRINETHIRE_PROFILE_FIELDS.email,
    TRINETHIRE_PROFILE_FIELDS.address,
    TRINETHIRE_PROFILE_FIELDS.city,
    TRINETHIRE_PROFILE_FIELDS.state,
    TRINETHIRE_PROFILE_FIELDS.postal,
    TRINETHIRE_PROFILE_FIELDS.phone,
  ]) {
    const el = form.querySelector(`#${CSS.escape(id)}`);
    if (!el) continue;
    const row = el.closest(".form-group") ?? el.parentElement;
    if (row && isRequiredRow(row)) ids.push(id);
  }
  return ids;
}

// --- Field rows ------------------------------------------------------------

function isEeoRow(row: Element): boolean {
  if (row.querySelector('input[name="applicant[gender]"]')) return true;
  if (row.querySelector('input[name="applicant[ethnicity]"]')) return true;
  if (row.querySelector('input[name="applicant[veteran_status][]"]')) return true;
  if (row.querySelector('input[name="applicant[disability_status]"]')) return true;
  if (row.querySelector(".applicant-veteran-status-label")) return true;
  if (row.querySelector(".applicant-disability-status-label")) return true;
  const label = (row.querySelector("label")?.textContent ?? "").trim().toUpperCase();
  return (
    label === "GENDER" ||
    label === "ETHNICITY" ||
    label === "VETERAN STATUS" ||
    label === "DISABILITY STATUS"
  );
}

function isSkipRow(row: Element): boolean {
  if (row.classList.contains("applicant-skills")) return true;
  if (row.querySelector("#applicant_resumes_resume") || row.querySelector("#resume_field")) {
    return true;
  }
  if (row.querySelector(".attach-another-files-attach-another-file")) return true;
  if (row.querySelector("#apply_candidate")) return true;
  if (isEeoRow(row)) return true;

  // Intro / legal copy blocks with no controls.
  if (!row.querySelector('input:not([type="hidden"]), textarea, select')) return true;

  return false;
}

/** Top-level form groups + questionnaire question groups (excludes resume / EEO). */
export function fieldRows(form: HTMLFormElement): Element[] {
  const rows: Element[] = [];
  const seen = new Set<Element>();

  const add = (row: Element) => {
    if (seen.has(row)) return;
    seen.add(row);
    if (isSkipRow(row)) return;
    rows.push(row);
  };

  for (const row of form.querySelectorAll(":scope > .form-group")) {
    add(row);
  }
  for (const row of form.querySelectorAll(".questionnaire-questions > .form-group")) {
    add(row);
  }

  return rows;
}

export function isRequiredRow(row: Element): boolean {
  if (row.querySelector("label.required")) return true;
  const mandatory = row.querySelector<HTMLInputElement>("input.question-mandatory");
  if (mandatory && mandatory.value === "true") return true;
  return Array.from(
    row.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required);
}

function labelElement(row: Element): HTMLElement | null {
  return (
    row.querySelector<HTMLElement>(":scope > label") ??
    row.querySelector<HTMLElement>("label.required") ??
    row.querySelector<HTMLElement>("label")
  );
}

export function normalizedLabel(row: Element): string {
  return cleanLabelText(labelElement(row)?.textContent ?? "");
}

export type RowControl = "text" | "textarea" | "file" | "select" | "radio" | "checkbox" | "date";

function visibleTextInput(row: Element): HTMLInputElement | HTMLTextAreaElement | null {
  return (
    row.querySelector<HTMLTextAreaElement>("textarea") ??
    row.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"]):not([type="button"])'
    )
  );
}

/** Companion toggle on the salary amount — not a question answer. */
function isPerHourCheckbox(input: HTMLInputElement): boolean {
  return input.name === "applicant[is_per_hour]";
}

function questionCheckboxes(row: Element): HTMLInputElement[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    (input) => !isPerHourCheckbox(input)
  );
}

function isDesiredSalaryInput(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  return (
    el.id === "applicant_desired_salary" ||
    el.getAttribute("name") === "applicant[desired_salary]"
  );
}

/** TrinetHire renders an empty salary as 0 / 0.0 and then rejects it as missing. */
function salaryAmountIsMissing(value: string): boolean {
  const trimmed = value.trim().replace(/[$,\s]/g, "");
  if (!trimmed) return true;
  const amount = Number(trimmed);
  return !Number.isFinite(amount) || amount <= 0;
}

function normalizeDesiredSalary(
  raw: string,
  el: HTMLInputElement | HTMLTextAreaElement
): string {
  const matches = [...raw.matchAll(/(\d[\d,]*(?:\.\d+)?)/g)].map((m) => m[1].replace(/,/g, ""));
  if (matches.length === 0) return "";

  let amount = Number(matches[0]);
  if (matches.length >= 2) {
    const low = Number(matches[0]);
    const high = Number(matches[1]);
    if (Number.isFinite(low) && Number.isFinite(high) && low > 0 && high > 0) {
      amount = Math.round((low + high) / 2);
    }
  }
  if (!Number.isFinite(amount) || amount <= 0) return "";

  let text = Number.isInteger(amount) ? String(Math.round(amount)) : String(amount);
  const max = el instanceof HTMLInputElement ? el.maxLength : -1;
  if (max > 0 && text.length > max) text = text.slice(0, max);
  return text;
}

export function isDesiredSalaryRow(row: Element): boolean {
  return (
    row.querySelector("#applicant_desired_salary") != null ||
    row.querySelector('input[name="applicant[desired_salary]"]') != null
  );
}

export function controlType(row: Element): RowControl | null {
  if (row.querySelector('input[type="file"]')) return "file";
  if (row.querySelector("textarea")) return "textarea";
  if (row.querySelector("select")) return "select";
  if (row.querySelector('input[type="radio"]')) return "radio";
  // The salary row's "per hour" checkbox must not hide the amount input.
  if (questionCheckboxes(row).length > 0) return "checkbox";
  const text = visibleTextInput(row);
  if (text) {
    if (
      text.classList.contains("datetimepicker") ||
      text.classList.contains("input-datetimepicker")
    ) {
      return "date";
    }
    return "text";
  }
  return null;
}

/** Stable field id for ChatGPT / answers map. */
export function rowFieldId(row: Element): string | null {
  const select = row.querySelector<HTMLSelectElement>("select[id], select[name]");
  if (select?.id) return select.id;
  if (select?.name) return select.name;

  const answerInput = row.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    'input[name^="answers["], textarea[name^="answers["]'
  );
  if (answerInput?.name) {
    const match = answerInput.name.match(/^answers\[(\d+)\]/);
    if (match) return `answers[${match[1]}]`;
    return answerInput.name;
  }

  const text = visibleTextInput(row);
  if (text?.id) return text.id;
  if (text?.name) return text.name;

  const radio = row.querySelector<HTMLInputElement>('input[type="radio"][name]');
  if (radio?.name) return radio.name;

  const label = normalizedLabel(row);
  return label || null;
}

export function isProfileRow(row: Element): boolean {
  const id = rowFieldId(row);
  return id != null && isProfileFieldId(id);
}

// --- Options / fill --------------------------------------------------------

function optionLabelForInput(input: HTMLInputElement, row: Element): string {
  const dataLabel = input.getAttribute("data-label");
  if (dataLabel?.trim()) return cleanLabelText(dataLabel);

  const id = input.id;
  const label = id ? row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`) : null;
  const fromLabel = cleanLabelText(
    label?.textContent ?? input.closest("label")?.textContent ?? ""
  );
  return fromLabel || (input.value ?? "").trim();
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim();
  if (!option.value && !text) return true;
  if (option.value === "" || option.value === " ") return true;
  if (!text || text === " ") return true;
  return false;
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

export function extractSelectOptions(row: Element): string[] {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function selectHasValue(row: Element): boolean {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

function syncChosenDisplay(select: HTMLSelectElement): void {
  if (!select.id) return;
  const chosen = document.getElementById(`${select.id}_chosen`);
  if (!chosen) return;

  const selected = select.selectedOptions[0];
  const label = (selected?.textContent ?? selected?.value ?? "").trim();
  const span = chosen.querySelector(".chosen-single span");
  if (span && label) span.textContent = label;

  const anchor = chosen.querySelector("a.chosen-single");
  if (anchor && selected && !isPlaceholderSelectOption(selected)) {
    anchor.classList.remove("chosen-default");
  }
}

export function fillSelect(row: Element, value: string): boolean {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  if (selectHasValue(row)) return true;

  const wanted = normalizeChoice(value);
  const options = selectableOptions(select);
  const match =
    options.find((option) => normalizeChoice(option.textContent ?? option.value) === wanted) ??
    options.find((option) => normalizeChoice(option.textContent ?? option.value).includes(wanted)) ??
    options.find((option) => wanted.includes(normalizeChoice(option.textContent ?? option.value))) ??
    options.find((option) => normalizeChoice(option.value) === wanted);

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  syncChosenDisplay(select);
  return selectHasValue(row);
}

function choiceInputs(row: Element): HTMLInputElement[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
}

export function extractRadioOptions(row: Element): string[] {
  return choiceInputs(row)
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

export function radioHasValue(row: Element): boolean {
  return choiceInputs(row).some((input) => input.checked);
}

export function fillRadio(row: Element, value: string): boolean {
  if (radioHasValue(row)) return true;

  const wanted = normalizeChoice(value);
  const inputs = choiceInputs(row);
  const match =
    inputs.find((input) => normalizeChoice(input.value || optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)).includes(wanted)) ??
    inputs.find((input) => wanted.includes(normalizeChoice(optionLabelForInput(input, row))));

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

function checkboxInputs(row: Element): HTMLInputElement[] {
  return questionCheckboxes(row);
}

export function extractCheckboxOptions(row: Element): string[] {
  return checkboxInputs(row)
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

export function checkboxGroupHasValue(row: Element): boolean {
  return checkboxInputs(row).some((input) => input.checked);
}

export function fillCheckboxGroup(row: Element, value: string | string[]): boolean {
  const raw = Array.isArray(value) ? value : [value];
  const wanted = raw
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = checkboxInputs(row);
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value || optionLabelForInput(input, row)) === choice) ??
      inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(optionLabelForInput(input, row));
        return label.includes(choice) || choice.includes(label);
      });
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) => {
    const match =
      inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(optionLabelForInput(input, row));
        return label.includes(choice) || choice.includes(label);
      });
    return match?.checked ?? false;
  });
}

export function fillTextInput(row: Element, value: string): boolean {
  const el = visibleTextInput(row);
  if (!el) return false;

  if (isDesiredSalaryInput(el)) {
    if (!salaryAmountIsMissing(el.value)) return true;
    const next = normalizeDesiredSalary(value, el);
    if (!next) return false;
    setNativeValue(el, next);
    return !salaryAmountIsMissing(el.value);
  }

  if ((el.value ?? "").trim()) return true;
  setNativeValue(el, value);
  return (el.value ?? "").trim().length > 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

function formatMmDdYyyy(date: Date): string {
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}/${date.getFullYear()}`;
}

/**
 * Normalize ChatGPT / free-text dates to MM/DD/YYYY for Hire's bootstrap-datetimepicker.
 * Unparseable relative answers (ASAP, N weeks) fall back to a concrete calendar date.
 */
export function normalizeHireDate(value: string): string {
  const raw = value.trim();
  if (!raw) return "";

  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${pad2(Number(iso[2]))}/${pad2(Number(iso[3]))}/${iso[1]}`;

  const mdy = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (mdy) {
    const year = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${pad2(Number(mdy[1]))}/${pad2(Number(mdy[2]))}/${year}`;
  }

  const monthName = raw.match(
    /^([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/
  );
  if (monthName) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const idx = months.findIndex((m) => m.startsWith(monthName[1].toLowerCase().slice(0, 3)));
    if (idx >= 0) {
      return `${pad2(idx + 1)}/${pad2(Number(monthName[2]))}/${monthName[3]}`;
    }
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (/^(asap|immediate(ly)?|now|today|earliest|available\s+immediately)$/i.test(raw)) {
    return formatMmDdYyyy(today);
  }

  const weeks = raw.match(/(\d+)\s*weeks?/i);
  if (weeks) return formatMmDdYyyy(addDays(today, Number(weeks[1]) * 7));

  const days = raw.match(/(\d+)\s*days?/i);
  if (days) return formatMmDdYyyy(addDays(today, Number(days[1])));

  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) return formatMmDdYyyy(new Date(parsed));

  // Last resort — today (picker rejects free text and clears the input).
  return formatMmDdYyyy(today);
}

function dateInputHasValidValue(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  return /^\d{1,2}\/\d{1,2}\/\d{4}$/.test((el.value ?? "").trim());
}

/** Run a snippet in the page world so jQuery / DateTimePicker plugins are reachable. */
function runInPage(fnSource: string, ...args: string[]): void {
  const script = document.createElement("script");
  script.textContent = `(${fnSource})(${args.map((a) => JSON.stringify(a)).join(",")});`;
  (document.documentElement || document.head || document.body).appendChild(script);
  script.remove();
}

/** Fill datetimepicker (onkeydown blocked) with MM/DD/YYYY so the plugin doesn't clear it. */
export function fillDateInput(row: Element, value: string): boolean {
  const el = visibleTextInput(row);
  if (!el || !(el instanceof HTMLInputElement)) return false;
  if (dateInputHasValidValue(el)) return true;

  const formatted = normalizeHireDate(value);
  if (!formatted) return false;

  // Prefer the page DateTimePicker API when present (content script can't see page jQuery).
  if (el.id) {
    runInPage(
      `function (id, formatted) {
        var el = document.getElementById(id);
        if (!el) return;
        var $ = window.jQuery || window.$;
        try {
          if ($ && $(el).data("DateTimePicker")) {
            $(el).data("DateTimePicker").date(formatted);
            return;
          }
        } catch (e) {}
        var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        setter?.call(el, formatted);
        el.setAttribute("value", formatted);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        if ($) {
          try { $(el).trigger("change"); } catch (e) {}
        }
      }`,
      el.id,
      formatted
    );
  } else {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(el, formatted);
    el.setAttribute("value", formatted);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  if (dateInputHasValidValue(el)) return true;

  // Last resort: force the value in the content-script world.
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(el, formatted);
  el.setAttribute("value", formatted);
  return dateInputHasValidValue(el);
}

export function nativeInputHasValue(row: Element): boolean {
  const el = visibleTextInput(row);
  if (!el) return false;
  if (
    el.classList.contains("datetimepicker") ||
    el.classList.contains("input-datetimepicker")
  ) {
    return dateInputHasValidValue(el);
  }
  if (isDesiredSalaryInput(el)) return !salaryAmountIsMissing(el.value);
  return (el.value ?? "").trim().length > 0;
}

export function rowIsFilled(row: Element): boolean {
  const type = controlType(row);
  switch (type) {
    case "textarea":
    case "text":
      return nativeInputHasValue(row);
    case "date":
      return nativeInputHasValue(row);
    case "select":
      return selectHasValue(row);
    case "file":
      return resumeUploadComplete();
    case "radio":
      return radioHasValue(row);
    case "checkbox":
      return checkboxGroupHasValue(row);
    default:
      return false;
  }
}

// --- Skills self-assessment ------------------------------------------------

export interface SkillQuestion {
  id: string;
  label: string;
  element: Element;
}

/** Each skill row is required by server validation even without label.required. */
export function skillQuestions(form: HTMLFormElement): SkillQuestion[] {
  const section = form.querySelector(".applicant-skills");
  if (!section) return [];

  const skills: SkillQuestion[] = [];
  for (const li of section.querySelectorAll("li")) {
    const radio = li.querySelector<HTMLInputElement>('input[type="radio"][name^="skill_score"]');
    if (!radio?.name) continue;
    const skillName = cleanLabelText(li.querySelector(".skill-name")?.textContent ?? "");
    if (!skillName) continue;
    skills.push({
      id: radio.name,
      label: `Skills Self-Assessment: ${skillName}`,
      element: li,
    });
  }
  return skills;
}

export function findSkillById(id: string): SkillQuestion | null {
  const form = getForm();
  if (!form) return null;
  return skillQuestions(form).find((s) => s.id === id) ?? null;
}

export function skillHasValue(skill: Element): boolean {
  return Array.from(skill.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function extractSkillOptions(skill: Element): string[] {
  return Array.from(skill.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => optionLabelForInput(input, skill))
    .filter(Boolean);
}

export function fillSkillRadio(skill: Element, value: string): boolean {
  if (skillHasValue(skill)) return true;
  return fillRadio(skill, value);
}

// --- EEO -------------------------------------------------------------------

function fillRadioGroupByName(
  form: HTMLFormElement,
  name: string,
  pick: (options: string[]) => string
): boolean {
  const inputs = Array.from(
    form.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`)
  );
  if (inputs.length === 0) return true;
  if (inputs.some((i) => i.checked)) return true;

  const options = inputs.map((i) => i.getAttribute("data-label") || i.value).filter(Boolean);
  const choice = pick(options);
  if (!choice) return false;

  const wanted = normalizeChoice(choice);
  const match =
    inputs.find((i) => normalizeChoice(i.getAttribute("data-label") || i.value) === wanted) ??
    inputs.find((i) => normalizeChoice(i.getAttribute("data-label") || "").includes(wanted)) ??
    inputs.find((i) => wanted.includes(normalizeChoice(i.getAttribute("data-label") || i.value))) ??
    inputs[inputs.length - 1];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

/**
 * Veteran status mixes checkboxes (protected classes) and radios (Not a Veteran / decline).
 * Prefer radio "Not a Veteran" (or not a protected veteran), else last radio.
 */
function fillVeteranStatus(form: HTMLFormElement): boolean {
  const radios = Array.from(
    form.querySelectorAll<HTMLInputElement>(
      '#veteran_status_radio_group input[type="radio"], input[type="radio"][name="applicant[veteran_status][]"]'
    )
  );
  if (radios.length === 0) {
    // No radio group — leave checkboxes alone (optional).
    return true;
  }
  if (radios.some((r) => r.checked)) return true;

  const options = radios.map((i) => i.getAttribute("data-label") || i.value).filter(Boolean);
  const choice = pickVeteranOption(options);
  if (!choice) return false;

  const wanted = normalizeChoice(choice);
  const match =
    radios.find((i) => normalizeChoice(i.getAttribute("data-label") || i.value) === wanted) ??
    radios.find((i) => normalizeChoice(i.getAttribute("data-label") || "").includes(wanted)) ??
    radios[radios.length - 1];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

/** Template-fill voluntary EEO radios when present. */
export function fillEeoFields(): void {
  const form = getForm();
  if (!form) return;

  fillRadioGroupByName(form, "applicant[gender]", pickGenderOption);
  fillRadioGroupByName(form, "applicant[ethnicity]", pickEthnicityOption);
  fillVeteranStatus(form);
  fillRadioGroupByName(form, "applicant[disability_status]", pickDisabilityOption);
}

export function eeoFieldsComplete(): boolean {
  const form = getForm();
  if (!form) return true;

  const groups: Array<{ name: string; required: boolean }> = [
    { name: "applicant[gender]", required: false },
    { name: "applicant[ethnicity]", required: false },
    { name: "applicant[disability_status]", required: false },
  ];

  for (const { name } of groups) {
    const inputs = Array.from(
      form.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`)
    );
    if (inputs.length === 0) continue;
    // EEO is optional — only require completeness when we attempted fill and
    // the group is still empty after fillEeoFields. Validate as soft: if present
    // and empty, treat as incomplete so make() retries.
    if (!inputs.some((i) => i.checked)) return false;
  }

  const veteranRadios = Array.from(
    form.querySelectorAll<HTMLInputElement>(
      '#veteran_status_radio_group input[type="radio"], input[type="radio"][name="applicant[veteran_status][]"]'
    )
  );
  if (veteranRadios.length > 0 && !veteranRadios.some((r) => r.checked)) {
    return false;
  }

  return true;
}

// --- Submit ----------------------------------------------------------------

function findSubmitButton(): HTMLInputElement | HTMLButtonElement | null {
  return (
    document.querySelector<HTMLInputElement>("#apply_candidate") ??
    document.querySelector<HTMLButtonElement>('button[type="submit"]') ??
    null
  );
}

export function isSubmitButtonEnabled(): boolean {
  const btn = findSubmitButton();
  if (!btn) return false;
  if (btn instanceof HTMLButtonElement && btn.disabled) return false;
  if (btn instanceof HTMLInputElement && btn.disabled) return false;
  return true;
}

export function clickSubmit(): boolean {
  const btn = findSubmitButton();
  if (!btn || !isSubmitButtonEnabled()) return false;
  btn.click();
  return true;
}
