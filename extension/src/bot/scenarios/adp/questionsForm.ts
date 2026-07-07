import {
  type BotFormField,
  type BotFillResult,
  type BotProfileDetail,
} from "../../types";
import {
  clickSdfRadio,
  clickWfnRadio,
  fillSdfSelectByValue,
  fillSdfSelectFirstOption,
  inputHasValue,
  isWizardStep,
  loadSdfSelectOptions,
  sdfRadioChecked,
  sdfSelectHasValue,
  setNativeValue,
  typeTextIncrementally,
} from "./dom";
import { ADP_WIZARD_STEPS } from "./scenes/constants";

function questionRows(): Element[] {
  return Array.from(document.querySelectorAll(".quesitions-container .qMainDiv, .additional-question.qMainDiv"));
}

function labelForRow(row: Element): string {
  const label = row.querySelector<HTMLElement>("label.qLabel, span.qLabel, #desiredSalaryLabel");
  return (label?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function rowControlType(row: Element): BotFormField["type"] | null {
  if (row.querySelector("sdf-select-simple")) return "select";
  if (row.querySelector("sdf-radio-group, wfn-radio-button")) return "radio";
  if (row.querySelector(".vdl-date-time-picker input[type='text']")) return "date";
  if (row.querySelector("textarea")) return "textarea";
  if (row.querySelector('input[type="text"]')) return "text";
  return null;
}

function fieldIdForRow(row: Element): string {
  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id) return select.id;
  const input = row.querySelector<HTMLInputElement>('input[type="text"]');
  if (input?.id) return input.id;
  const label = labelForRow(row);
  return label || `row-${questionRows().indexOf(row)}`;
}

function datePlaceholderForRow(row: Element): string {
  const input = row.querySelector<HTMLInputElement>(".vdl-date-time-picker input[type='text']");
  return input?.getAttribute("placeholder")?.trim() ?? "";
}

function rowHasValidationError(row: Element): boolean {
  return row.querySelector(".question-error, .vdl-validation-error.error-color:not(:empty)") != null;
}

function focusRowPrimaryControl(row: Element): void {
  const input = row.querySelector<HTMLInputElement>("input[type='text']");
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
  const selectTrigger = row.querySelector<HTMLElement>("sdf-select-simple .trigger-button");
  if (selectTrigger) {
    selectTrigger.focus();
    return;
  }
  const radio = row.querySelector<HTMLElement>("sdf-radio-button, wfn-radio-button");
  radio?.focus();
}

function rowIsFilled(row: Element): boolean {
  if (rowHasValidationError(row)) return false;

  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id && sdfSelectHasValue(select.id)) return true;

  const radioGroup = row.querySelector("sdf-radio-group");
  if (radioGroup) {
    const checked = radioGroup.querySelector('[aria-checked="true"]');
    if (checked) return true;
  }

  const wfnRadios = row.querySelectorAll("wfn-radio-button");
  for (const wfn of wfnRadios) {
    const inner = wfn.querySelector("sdf-radio-button");
    if (inner?.getAttribute("aria-checked") === "true") return true;
  }

  const input = row.querySelector<HTMLInputElement>('input[type="text"], textarea');
  if (input?.id && inputHasValue(input.id)) return true;

  return false;
}

function salaryBlockFilled(): boolean {
  const amount = document.getElementById("desiredSalaryId");
  const currency = document.getElementById("add_info_select_box");
  if (!(amount instanceof HTMLInputElement)) return true;
  if (!amount.value.trim()) return false;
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
    const label = labelForRow(row);
    if (!label) continue;
    const required = Boolean(row.querySelector(".mdf-required-indicator"));
    if (!required && !row.querySelector('[aria-required="true"]')) continue;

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
      const options = await loadSdfSelectOptions(selectId);
      if (options.length) field.options = options;
    }

    fields.push(field);
  }

  const salaryLabel = document.getElementById("desiredSalaryLabel");
  if (salaryLabel?.classList.contains("required")) {
    if (!onlyInvalid || !salaryBlockFilled()) {
      fields.push({
        id: "desiredSalaryId",
        label: "What is your desired salary?",
        type: "text",
        required: true,
        source: "question",
      });
    }
  }

  return fields;
}

async function fillQuestionRow(row: Element, answer: string): Promise<boolean> {
  if (rowHasValidationError(row)) {
    focusRowPrimaryControl(row);
  }

  const select = row.querySelector<HTMLElement>("sdf-select-simple");
  if (select?.id) {
    return fillSdfSelectByValue(select.id, answer);
  }

  const yesRadio = row.querySelector<HTMLElement>('[id^="questionYes_"]');
  const noRadio = row.querySelector<HTMLElement>('[id^="questionNo_"]');
  if (yesRadio || noRadio) {
    const pickYes = /^yes$/i.test(answer.trim());
    const target = pickYes ? yesRadio : noRadio;
    if (target?.id) return clickSdfRadio(target.id);
  }

  const wfnYes = row.querySelector<HTMLElement>("wfn-radio-button#yes");
  const wfnNo = row.querySelector<HTMLElement>("wfn-radio-button#no");
  if (wfnYes || wfnNo) {
    const pickYes = /^yes$/i.test(answer.trim());
    const target = pickYes ? wfnYes : wfnNo;
    if (target?.id) return clickWfnRadio(target.id);
  }

  const input = row.querySelector<HTMLInputElement>("input[type='text']");
  if (input instanceof HTMLInputElement) {
    await typeTextIncrementally(input, answer);
    return inputHasValue(input.id);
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

  for (const field of fields) {
    if (field.id === "desiredSalaryId") {
      const raw = answers[field.id] ?? answers[field.label] ?? "";
      const amount = String(raw).replace(/[^\d.]/g, "");
      if (!amount) {
        if (field.required) missingRequired.push(field.id);
        continue;
      }
      if (!sdfRadioChecked("annually") && !sdfRadioChecked("hourly")) {
        clickSdfRadio("annually");
      }
      const desiredSalaryInput = document.getElementById("desiredSalaryId");
      if (desiredSalaryInput instanceof HTMLInputElement) {
        await typeTextIncrementally(desiredSalaryInput, amount);
      }
      if (inputHasValue("desiredSalaryId")) {
        await fillSdfSelectFirstOption("add_info_select_box");
        filled.push(field.id);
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

    const raw = answers[field.id] ?? answers[field.label] ?? "";
    const answer = Array.isArray(raw) ? raw[0] ?? "" : String(raw);
    if (!answer) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    if (await fillQuestionRow(row, answer)) filled.push(field.id);
    else if (field.required) missingRequired.push(field.id);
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
