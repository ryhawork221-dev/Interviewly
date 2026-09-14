import {
  type BotFormField,
  type BotFillResult,
  type BotProfileDetail,
} from "../../types";
import { findAnswerForField } from "../../answers";
import {
  clickSdfRadio,
  clickWfnRadio,
  fillSelectByValue,
  fillSdfSelectFirstOption,
  fillSelect,
  inputHasValue,
  isWizardStep,
  loadMdfSelectOptions,
  loadSdfSelectOptions,
  mdfSelectHasValue,
  pickUnitedStatesDollar,
  sdfSelectHasValue,
  setNativeValue,
  typeTextIncrementally,
  wfnRadioChecked,
} from "./dom";
import { ADP_WIZARD_STEPS } from "./scenes/constants";

function questionRows(): Element[] {
  return Array.from(document.querySelectorAll(".quesitions-container .qMainDiv, .additional-question.qMainDiv"));
}

/** Dedicated salary block (#desiredSalaryId + currency sdf-select) — not a generic question row. */
function isDesiredSalaryRow(row: Element): boolean {
  return row.id === "desiredEmplSalaryBlock" || row.querySelector("#desiredSalaryId") != null;
}

function labelForRow(row: Element): string {
  const label = row.querySelector<HTMLElement>("label.qLabel, span.qLabel, #desiredSalaryLabel");
  return (label?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Amount text input — skips react-select currency comboboxes in the same row. */
function amountInputInRow(row: Element): HTMLInputElement | null {
  const currencyAmount = row.querySelector<HTMLInputElement>("input.currency[type='text']");
  if (currencyAmount) return currencyAmount;

  for (const input of row.querySelectorAll<HTMLInputElement>('input[type="text"]')) {
    if (input.getAttribute("role") === "combobox") continue;
    if (input.classList.contains("MDFSelectBox__input")) continue;
    if (/^question_currency_type_/i.test(input.id)) continue;
    return input;
  }
  return null;
}

/** ADP years/count questions use type=text with class `question__number`. */
function isNumberQuestionInput(input: HTMLInputElement): boolean {
  if (input.classList.contains("question__number")) return true;
  const mode = (input.getAttribute("inputmode") ?? "").toLowerCase();
  return mode === "numeric" || mode === "decimal";
}

const NUMBER_FORMAT_DESCRIPTION =
  "Answer with a single number as digits only (e.g. 5). Do not include words, '+', ranges, 'years', or punctuation.";

/** Pull a numeric token out of ChatGPT answers like "5+ years" / "5 years". */
function numericAnswer(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/(\d+(?:\.\d+)?)/);
  return match?.[1] ?? null;
}

function validationMessageForRow(row: Element): string {
  const el = row.querySelector(".vdl-validation-error.error-color");
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Companion currency MDF select (e.g. question_currency_type_0). */
function currencySelectIdInRow(row: Element): string | null {
  const byId = row.querySelector<HTMLInputElement>('input[id^="question_currency_type_"]');
  if (byId?.id) return byId.id;
  const byAria = row.querySelector<HTMLInputElement>(
    'input[aria-label="Select currency type"], input[aria-label*="currency" i]'
  );
  if (byAria?.id) return byAria.id;
  const inDiv = row.querySelector<HTMLInputElement>(
    ".currencySelectDiv input.MDFSelectBox__input, .currencyGsrIndicatorClass input[role='combobox']"
  );
  return inDiv?.id ?? null;
}

/**
 * Standalone screening question rendered as React MDFSelectBox (not currency companion).
 * Example: years of desktop experience — menu portals to body as `.MDFSelectBox__menu-portal`.
 */
function mdfQuestionSelectInRow(row: Element): HTMLInputElement | null {
  if (amountInputInRow(row)) return null;
  const currencyId = currencySelectIdInRow(row);
  for (const input of row.querySelectorAll<HTMLInputElement>(
    "input.MDFSelectBox__input, .css-b62m3t-container input[role='combobox']"
  )) {
    if (currencyId && input.id === currencyId) continue;
    if (input.closest(".currencySelectDiv, .currencyGsrIndicatorClass, .additional-info-currency-option-list")) {
      continue;
    }
    return input;
  }
  return null;
}

async function fillCurrencySelectInRow(row: Element): Promise<boolean> {
  const currencyId = currencySelectIdInRow(row);
  if (!currencyId) return true;
  if (mdfSelectHasValue(currencyId)) return true;
  return fillSelect(currencyId, pickUnitedStatesDollar);
}

function rowControlType(row: Element): BotFormField["type"] | null {
  if (row.querySelector("sdf-select-simple")) return "select";
  if (mdfQuestionSelectInRow(row)) return "select";
  if (row.querySelector("sdf-radio-group, wfn-radio-button")) return "radio";
  if (row.querySelector(".vdl-date-time-picker input[type='text']")) return "date";
  if (row.querySelector("textarea")) return "textarea";
  const amount = amountInputInRow(row);
  if (amount) return isNumberQuestionInput(amount) ? "number" : "text";
  return null;
}

function fieldIdForRow(row: Element): string {
  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id) return select.id;

  const mdf = mdfQuestionSelectInRow(row);
  if (mdf?.id) return mdf.id;

  const input = amountInputInRow(row);
  if (input?.id) return input.id;

  // Prefer label[for] / questionYes_N so duplicate labels still get unique ids.
  const labelEl = row.querySelector<HTMLLabelElement>("label.qLabel[for]");
  const forId = labelEl?.getAttribute("for")?.trim();
  if (forId) return forId;

  const yesRadio = row.querySelector<HTMLElement>('[id^="questionYes_"]');
  if (yesRadio?.id) {
    const suffix = yesRadio.id.replace(/^questionYes_/, "");
    if (suffix) return `question_${suffix}`;
  }

  if (row.id) return row.id;

  const label = labelForRow(row);
  if (label) return `${label}#${questionRows().indexOf(row)}`;
  return `row-${questionRows().indexOf(row)}`;
}

function answerTextForField(
  field: BotFormField,
  answers: Record<string, string | string[]>
): string {
  const raw = findAnswerForField(field, answers);
  if (raw == null) return "";
  return Array.isArray(raw) ? (raw[0] ?? "") : String(raw);
}

function datePlaceholderForRow(row: Element): string {
  const input = row.querySelector<HTMLInputElement>(".vdl-date-time-picker input[type='text']");
  return input?.getAttribute("placeholder")?.trim() ?? "";
}

function rowHasValidationError(row: Element): boolean {
  return row.querySelector(".question-error, .vdl-validation-error.error-color:not(:empty)") != null;
}

/** Screening * plus additional-info labels that use `.qLabel.required` (employee referral). */
function rowIsRequired(row: Element): boolean {
  if (row.querySelector(".mdf-required-indicator, [aria-required='true']")) return true;
  if (row.querySelector(".qLabel.required")) return true;
  return row.classList.contains("qMainDivrequired");
}

function rowHasCheckedRadio(row: Element): boolean {
  const radioGroup = row.querySelector("sdf-radio-group");
  if (radioGroup?.querySelector('[aria-checked="true"]')) return true;
  for (const rb of row.querySelectorAll("sdf-radio-button")) {
    if (rb.getAttribute("aria-checked") === "true") return true;
  }
  for (const wfn of row.querySelectorAll("wfn-radio-button")) {
    if (wfnRadioChecked(wfn)) return true;
  }
  return false;
}

function matchWfnRadio(row: Element, answer: string): HTMLElement | null {
  const radios = Array.from(row.querySelectorAll<HTMLElement>("wfn-radio-button"));
  if (radios.length === 0) return null;

  const answerNorm = answer.trim().toLowerCase();
  const optionText = (el: HTMLElement) =>
    (el.getAttribute("value") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();

  const exact = radios.find((el) => optionText(el) === answerNorm);
  if (exact) return exact;

  if (/^yes\b/i.test(answerNorm)) {
    return radios.find((el) => optionText(el) === "yes") ?? null;
  }
  if (/^no\b/i.test(answerNorm)) {
    return radios.find((el) => optionText(el) === "no") ?? null;
  }
  return null;
}

/** Field id → visible ADP validation message (e.g. "Invalid data."). */
export function questionValidationErrors(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of questionRows()) {
    if (isDesiredSalaryRow(row)) continue;
    if (!rowHasValidationError(row)) continue;
    const id = fieldIdForRow(row);
    out[id] = validationMessageForRow(row) || "Invalid data.";
  }
  return out;
}

function focusRowPrimaryControl(row: Element): void {
  const input = amountInputInRow(row);
  if (input) {
    input.click();
    input.focus();
    return;
  }
  const textarea = row.querySelector<HTMLTextAreaElement>("textarea");
  if (textarea) {
    textarea.click();
    textarea.focus();
    return;
  }
  const mdf = mdfQuestionSelectInRow(row);
  if (mdf) {
    mdf.click();
    mdf.focus();
    return;
  }
  const selectTrigger = row.querySelector<HTMLElement>("sdf-select-simple .trigger-button");
  if (selectTrigger) {
    selectTrigger.focus();
    return;
  }
  const radio = row.querySelector<HTMLElement>("sdf-radio-button, wfn-radio-button");
  radio?.focus();
}

function rowIsFilled(row: Element): boolean {
  // A selected radio counts even if ADP left `.question-error` from a prior submit.
  if (rowHasCheckedRadio(row)) return true;

  if (rowHasValidationError(row)) return false;

  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id && sdfSelectHasValue(select.id)) return true;

  const mdf = mdfQuestionSelectInRow(row);
  if (mdf?.id && mdfSelectHasValue(mdf.id)) return true;

  const currencyId = currencySelectIdInRow(row);
  if (currencyId && !mdfSelectHasValue(currencyId)) return false;

  const input = amountInputInRow(row);
  if (input?.id && inputHasValue(input.id)) return true;

  const textarea = row.querySelector<HTMLTextAreaElement>("textarea");
  if (textarea?.id && inputHasValue(textarea.id)) return true;

  return false;
}

/** ADP desired-salary input accepts a single amount of at most 7 digits. */
function parseDesiredSalaryAmount(raw: string): string | null {
  const matches = [...raw.matchAll(/(\d[\d,]*(?:\.\d+)?)/g)].map((m) =>
    m[1].replace(/,/g, "")
  );
  if (matches.length === 0) return null;

  let amount: number;
  if (matches.length >= 2) {
    const a = Number(matches[0]);
    const b = Number(matches[1]);
    amount =
      Number.isFinite(a) && Number.isFinite(b)
        ? Math.round((a + b) / 2)
        : Number(matches[0]);
  } else {
    amount = Number(matches[0]);
  }

  if (!Number.isFinite(amount) || amount <= 0) return null;
  const digits = String(Math.round(amount)).replace(/\D/g, "");
  if (!digits || digits.length > 7) return null;
  return digits;
}

function salaryHasValidationError(): boolean {
  const err = document.getElementById("desiredSalaryInvalidMessage");
  return Boolean(err?.textContent?.trim());
}

function salaryBlockFilled(): boolean {
  const amount = document.getElementById("desiredSalaryId");
  const currency = document.getElementById("add_info_select_box");
  if (!(amount instanceof HTMLInputElement)) return true;
  if (salaryHasValidationError()) return false;
  // ADP may reformat to "160,000.00" — parse as a number, don't strip punctuation into extra digits.
  if (!parseDesiredSalaryAmount(amount.value)) return false;
  if (currency && !sdfSelectHasValue("add_info_select_box")) return false;
  return true;
}

export function hasQuestionsStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.questions)) return true;
  return document.querySelector(".quesitions-container") != null;
}

/** Extract required question fields. Select options are loaded only when requested. */
export async function extractQuestionsForm(options: {
  onlyInvalid?: boolean;
  loadSelectOptions?: boolean;
} = {}): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const loadSelectOptions = options.loadSelectOptions === true;
  const fields: BotFormField[] = [];

  for (const row of questionRows()) {
    // Currency listbox has aria-required; Annually radio is often pre-checked — skip and handle below.
    if (isDesiredSalaryRow(row)) continue;

    const label = labelForRow(row);
    if (!label) continue;
    if (!rowIsRequired(row)) continue;

    const type = rowControlType(row);
    if (!type) continue;

    if (onlyInvalid && rowIsFilled(row)) continue;

    const field: BotFormField = {
      id: fieldIdForRow(row),
      label,
      type,
      required: true,
      source: "question",
    };

    if (type === "date") {
      const placeholder = datePlaceholderForRow(row);
      if (placeholder) field.description = `Answer format: ${placeholder}`;
    }

    if (type === "number") {
      field.description = NUMBER_FORMAT_DESCRIPTION;
    }

    if (type === "radio") {
      const options: string[] = [];
      for (const rb of row.querySelectorAll("sdf-radio-button")) {
        const text = (rb.getAttribute("label") ?? rb.textContent ?? "").trim();
        if (text) options.push(text);
      }
      for (const wfn of row.querySelectorAll("wfn-radio-button")) {
        const text = (wfn.textContent ?? "").trim();
        if (text) options.push(text);
      }
      if (options.length) field.options = options;
    }

    if (type === "select" && loadSelectOptions) {
      const selectId = field.id;
      const options = mdfQuestionSelectInRow(row)
        ? await loadMdfSelectOptions(selectId)
        : await loadSdfSelectOptions(selectId);
      if (options.length) field.options = options;
    }

    fields.push(field);
  }

  const salaryInput = document.getElementById("desiredSalaryId");
  const salaryLabel = document.getElementById("desiredSalaryLabel");
  const salaryRequired =
    salaryInput instanceof HTMLInputElement &&
    (salaryLabel?.classList.contains("required") === true ||
      Boolean(document.querySelector("#desiredEmplSalaryBlock .qLabel.required")));
  if (salaryRequired && (!onlyInvalid || !salaryBlockFilled())) {
    fields.push({
      id: "desiredSalaryId",
      label: (salaryLabel?.textContent ?? "What is your desired salary?").replace(/\s+/g, " ").trim(),
      type: "text",
      required: true,
      source: "question",
      description:
        "Answer with a single annual salary as digits only (max 7 digits), e.g. 150000. Do not include currency, commas, ranges, or 'annually'.",
    });
  }

  return fields;
}

async function fillQuestionRow(row: Element, answer: string): Promise<boolean> {
  if (rowHasValidationError(row)) {
    focusRowPrimaryControl(row);
  }

  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id) {
    return fillSelectByValue(select.id, answer);
  }

  const mdf = mdfQuestionSelectInRow(row);
  if (mdf?.id) {
    return fillSelectByValue(mdf.id, answer);
  }

  const yesRadio = row.querySelector<HTMLElement>('[id^="questionYes_"]');
  const noRadio = row.querySelector<HTMLElement>('[id^="questionNo_"]');
  if (yesRadio || noRadio) {
    const pickYes = /^yes$/i.test(answer.trim());
    const target = pickYes ? yesRadio : noRadio;
    if (target?.id) return clickSdfRadio(target.id);
  }

  const wfnTarget = matchWfnRadio(row, answer);
  if (wfnTarget) return clickWfnRadio(wfnTarget);

  const input = amountInputInRow(row);
  if (input instanceof HTMLInputElement) {
    const value =
      isNumberQuestionInput(input) ? (numericAnswer(answer) ?? answer) : answer;
    await typeTextIncrementally(input, value);
    const amountOk = Boolean(input.id && inputHasValue(input.id));
    const currencyOk = await fillCurrencySelectInRow(row);
    return amountOk && currencyOk;
  }

  const textarea = row.querySelector<HTMLTextAreaElement>("textarea");
  if (textarea instanceof HTMLTextAreaElement && textarea.id) {
    textarea.click();
    textarea.focus();
    textarea.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    setNativeValue(textarea, "");
    setNativeValue(textarea, answer);
    textarea.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    textarea.blur();
    return inputHasValue(textarea.id) && !rowHasValidationError(row);
  }

  return false;
}

function findRowByFieldId(fieldId: string): Element | null {
  for (const row of questionRows()) {
    if (fieldIdForRow(row) === fieldId) return row;
  }
  return null;
}

export async function fillQuestionsForm(
  answers: Record<string, string | string[]>,
  _profile: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const filledIds = new Set<string>();

  for (const field of fields) {
    if (field.id === "desiredSalaryId") {
      const answer = answerTextForField(field, answers);
      const amount = parseDesiredSalaryAmount(answer);
      if (!amount) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }
      if (/hourly/i.test(answer)) {
        clickSdfRadio("hourly");
      } else {
        clickSdfRadio("annually");
      }
      const desiredSalaryInput = document.getElementById("desiredSalaryId");
      if (desiredSalaryInput instanceof HTMLInputElement) {
        await typeTextIncrementally(desiredSalaryInput, amount);
      }
      if (inputHasValue("desiredSalaryId")) {
        await fillSdfSelectFirstOption("add_info_select_box");
        filled.push(field.id);
        filledIds.add(field.id);
      } else if (field.required) {
        missingRequired.push(field.id);
      }
      continue;
    }

    const row = findRowByFieldId(field.id);
    if (!row) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    const answer = answerTextForField(field, answers).trim();
    if (!answer) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    if (await fillQuestionRow(row, answer)) {
      filled.push(field.id);
      filledIds.add(field.id);
    } else if (field.required) {
      missingRequired.push(field.id);
    }
  }

  // Duplicate questions share a label; ChatGPT may answer once by label.
  // Copy that answer onto any still-empty rows with the same label.
  for (const row of questionRows()) {
    if (isDesiredSalaryRow(row)) continue;
    const id = fieldIdForRow(row);
    if (filledIds.has(id) || rowIsFilled(row)) continue;

    const label = labelForRow(row);
    if (!label) continue;
    const answer = answerTextForField({ id, label, type: "text", required: true, source: "question" }, answers).trim();
    if (!answer) continue;
    if (await fillQuestionRow(row, answer)) {
      filled.push(id);
      filledIds.add(id);
      const missIdx = missingRequired.indexOf(id);
      if (missIdx >= 0) missingRequired.splice(missIdx, 1);
    }
  }

  // Amount may already be filled from a prior pass while currency MDF is still empty.
  for (const row of questionRows()) {
    await fillCurrencySelectInRow(row);
  }

  return {
    filled,
    missingRequired,
    valid: missingRequired.length === 0,
  };
}

export function validateQuestionsForm(fields: BotFormField[]): {
  valid: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  for (const field of fields) {
    if (field.id === "desiredSalaryId") {
      if (!salaryBlockFilled()) missing.push(field.id);
      continue;
    }
    const row = findRowByFieldId(field.id);
    if (!row || !rowIsFilled(row)) missing.push(field.id);
  }
  return { valid: missing.length === 0, missing };
}
