import type { BotFormField } from "../../types";
import { loadPageCoverLetter } from "../../pageSession";
import {
  attachWorkdayFileInContainer,
  commitWorkdayDateWrapper,
  dateWrapperIsValid,
  fillInputById,
  fillWorkdayDateWrapper,
  inputByIdHasValue,
  isWorkdayElementVisible,
  isWorkdayMultiselectInput,
  multiselectHasValue,
  radioGroupSelected,
  selectRadioByNameValue,
  sleep,
  typingText,
  workdayFileUploadComplete,
} from "./dom";
import {
  buttonSelectFilled,
  extractButtonListboxOptions,
  extractMultiselectOptions,
  fillButtonListbox,
  fillSearchableMultiselect,
  openMultiselect,
  pickFromAssociatedMenu,
  type SelectLogContext,
} from "./select";

const LOG_PREFIX = "[bot] workday applicationQuestions";

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

const QUESTIONS_PAGE_IDS = [
  "applyFlowPrimaryQuestionsPage",
  "applyFlowSecondaryQuestionsPage",
  "applyFlowSupplementaryQuestionsPage",
] as const;

function getQuestionsPageRoot(): Element | null {
  for (const id of QUESTIONS_PAGE_IDS) {
    const el = document.querySelector(`[data-automation-id="${id}"]`);
    if (isWorkdayElementVisible(el)) return el;
  }
  return null;
}

function resolveFormRoot(root?: Element | null): Element | null {
  return root ?? getQuestionsPageRoot();
}

export function hasApplicationQuestionsPage(): boolean {
  return Boolean(getQuestionsPageRoot());
}

function questionLabel(fieldEl: Element): string {
  const rich = fieldEl.querySelector('[data-automation-id="richText"]');
  if (rich) return (rich.textContent ?? "").replace(/\*/g, "").trim();
  const label = fieldEl.querySelector("label");
  return (label?.textContent ?? "").replace(/\*/g, "").trim();
}

function isRequiredQuestionField(fieldEl: Element): boolean {
  if (fieldEl.querySelector('.requiredAsterisk, abbr[title="required"], abbr[class*="required"]')) {
    return true;
  }
  for (const label of fieldEl.querySelectorAll("label, legend")) {
    if (label.querySelector("abbr")?.textContent?.includes("*")) return true;
  }
  return Boolean(fieldEl.querySelector('[aria-required="true"]'));
}

const PLAIN_INPUT_TYPES = new Set(["text", "tel", "number", "email", "url", "search"]);

/** Hidden listbox value next to `button[aria-haspopup="listbox"]` (often no id). */
function isListboxValueCompanion(input: HTMLInputElement): boolean {
  if (input.closest('[data-automation-id="multiSelectContainer"]')) return true;
  if (input.getAttribute("aria-haspopup") === "listbox") return true;
  const parent = input.parentElement;
  if (!parent?.querySelector('button[aria-haspopup="listbox"]')) return false;
  return (
    !input.id ||
    input.previousElementSibling instanceof HTMLButtonElement ||
    input.nextElementSibling?.classList.contains("menu-icon") === true
  );
}

/**
 * Workday text/number questions are often `<input id>` with no type attribute.
 * `input[type="text"]` does not match those, so salary-style fields were skipped.
 */
function questionPlainInput(fieldEl: Element): HTMLInputElement | null {
  for (const el of fieldEl.querySelectorAll("input")) {
    if (!(el instanceof HTMLInputElement) || !el.id) continue;
    if (el.closest('[data-automation-id="dateInputWrapper"]')) continue;
    if (el.closest('[data-automation-id="multiSelectContainer"]')) continue;
    if (!PLAIN_INPUT_TYPES.has(el.type.toLowerCase())) continue;
    if (isListboxValueCompanion(el)) continue;
    return el;
  }
  return null;
}

function questionPlainInputType(input: HTMLInputElement, label: string): BotFormField["type"] {
  const htmlType = input.type.toLowerCase();
  if (htmlType === "email") return "email";
  if (htmlType === "tel") return "tel";
  if (htmlType === "url") return "url";
  if (htmlType === "number") return "number";
  const mode = (input.getAttribute("inputmode") ?? "").toLowerCase();
  if (mode === "numeric" || mode === "decimal") return "number";
  if (
    /\b(salary|compensation|wage|hourly rate|pay rate|annual pay|current pay)\b/i.test(label) ||
    /how much|annual salary|desired salary|expected salary|current salary/i.test(label)
  ) {
    return "number";
  }
  return "text";
}

function numericAnswer(answer: string): string {
  const cleaned = answer.replace(/[^0-9.]/g, "");
  return cleaned || answer.trim();
}

function radioOptionLabel(input: HTMLInputElement, scope: ParentNode = document): string {
  const id = input.id;
  if (id) {
    const label = scope.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label) return (label.textContent ?? "").trim();
  }
  return (input.closest(".css-1utp272")?.querySelector("label")?.textContent ?? "").trim();
}

function checkboxOptionLabel(input: HTMLInputElement, scope: ParentNode = document): string {
  return radioOptionLabel(input, scope);
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function dateFieldFilled(wrapperId: string): boolean {
  return dateWrapperIsValid(document.getElementById(wrapperId));
}

function isMonthYearDateWrapper(wrapper: Element): boolean {
  if (!wrapper.querySelector('[data-automation-id="dateSectionDay-input"]')) return true;
  const help = wrapper.querySelector('[id^="helpText-"]');
  const text = (help?.textContent ?? "").toLowerCase();
  return text.includes("mm/yyyy") || /\d{1,2}\/\d{4}/.test(text);
}

function dateFieldHint(wrapper: Element): string {
  const help = wrapper.querySelector('[id^="helpText-"]');
  const text = (help?.textContent ?? "").replace(/^current value is\s*/i, "").trim();
  if (/^\d{1,2}\/\d{4}$/.test(text)) return text;
  if (isMonthYearDateWrapper(wrapper)) return "MM/YYYY";
  return "MM/DD/YYYY";
}

function parseMonthYearAnswer(answer: string): { month: string; year: string } | null {
  const trimmed = answer.trim();
  const mmyyyy = trimmed.match(/^(\d{1,2})\s*[\/\-]\s*(\d{4})$/);
  if (mmyyyy) {
    return { month: String(parseInt(mmyyyy[1], 10)), year: mmyyyy[2] };
  }
  return null;
}

function defaultMonthYearAnswer(label: string): { month: string; year: string } {
  const now = new Date();
  if (/^to\b/i.test(label.trim()) || label.trim().toLowerCase() === "to") {
    return { month: String(now.getMonth() + 1), year: String(now.getFullYear()) };
  }
  const start = new Date(now.getFullYear() - 2, now.getMonth(), 1);
  return { month: String(start.getMonth() + 1), year: String(start.getFullYear()) };
}

function isEducationMultiselectField(fieldEl: Element): boolean {
  const panel = fieldEl.closest('[role="group"][aria-labelledby$="-panel"]');
  const panelLabel = panel?.getAttribute("aria-labelledby") ?? "";
  return panelLabel.startsWith("Education-") || /Education-\d+-panel$/.test(panelLabel);
}

function multiselectSearchSeed(label: string): string {
  if (/field of study/i.test(label)) return "information";
  if (/school|university/i.test(label)) return "university";
  if (/\bdegree\b/i.test(label)) return "bachelor";
  return "a";
}

function checkboxGroupFilled(groupId: string): boolean {
  const group = document.getElementById(groupId);
  return Boolean(group?.querySelector('input[type="checkbox"]:checked'));
}

function parseDateAnswer(answer: string): Date {
  const trimmed = answer.trim().toLowerCase();
  if (!trimmed || /^(immediately|asap|now|today|two weeks?|2 weeks?)/.test(trimmed)) {
    return new Date();
  }

  const mdy = answer.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mdy) {
    const year = mdy[3].length === 2 ? 2000 + parseInt(mdy[3], 10) : parseInt(mdy[3], 10);
    return new Date(year, parseInt(mdy[1], 10) - 1, parseInt(mdy[2], 10));
  }

  const parsed = new Date(answer);
  if (!isNaN(parsed.getTime())) return parsed;
  return new Date();
}

function pickAnswerOption(options: string[], answer: string): string {
  const a = answer.trim().toLowerCase();
  if (!a) return options[options.length - 1] ?? "";

  const exact = options.find((o) => o.trim().toLowerCase() === a);
  if (exact) return exact;

  const partial = options.find(
    (o) => o.toLowerCase().includes(a) || a.includes(o.trim().toLowerCase())
  );
  if (partial) return partial;

  return options[options.length - 1] ?? answer;
}

function isSelectFilled(buttonId: string): boolean {
  return buttonSelectFilled(buttonId, undefined, true);
}

/** Required Workday file upload (e.g. Cover Letter) inside a formField. */
function findFileUploadInField(fieldEl: Element): { id: string; container: Element } | null {
  // My Experience Resume/CV uses attachments-FileUpload and is filled separately.
  if (fieldEl.querySelector('[data-automation-id="attachments-FileUpload"]')) return null;

  const upload =
    fieldEl.querySelector('[data-automation-id$="-FileUpload"]') ??
    (fieldEl.querySelector('input[data-automation-id="file-upload-input-ref"], input[type="file"]')
      ? fieldEl
      : null);
  if (!upload) return null;
  if (upload.getAttribute("data-automation-id") === "attachments-FileUpload") return null;

  const selectBtn = upload.querySelector<HTMLButtonElement>(
    'button[data-automation-id="select-files"][id]'
  );
  const id =
    selectBtn?.id?.trim() ||
    upload.getAttribute("data-automation-id")?.trim() ||
    fieldEl.getAttribute("data-fkit-id")?.trim() ||
    "";
  if (!id) return null;
  return { id, container: upload };
}

function fileUploadContainerByFieldId(fieldId: string): Element | null {
  const byId = document.getElementById(fieldId);
  if (byId) {
    return (
      byId.closest('[data-automation-id$="-FileUpload"]') ??
      byId.closest('[data-automation-id^="formField-"]') ??
      byId.parentElement
    );
  }
  return document.querySelector(`[data-automation-id="${CSS.escape(fieldId)}"]`);
}

function isFileUploadFilled(fieldId: string): boolean {
  return workdayFileUploadComplete(fileUploadContainerByFieldId(fieldId));
}

function fillFileUploadAnswer(fieldId: string): boolean {
  if (isFileUploadFilled(fieldId)) return true;
  const container = fileUploadContainerByFieldId(fieldId);
  if (!container) return false;
  const blob = loadPageCoverLetter(fieldId);
  if (!blob?.dataBase64) return false;
  return attachWorkdayFileInContainer(
    container,
    blob.dataBase64,
    blob.filename ?? "cover letter.pdf"
  );
}

export function isQuestionFieldFilled(field: BotFormField): boolean {
  switch (field.type) {
    case "select":
      return isSelectFilled(field.id);
    case "radio":
      return radioGroupSelected(field.id);
    case "multiselect":
      return multiselectHasValue(field.id);
    case "checkbox":
      return checkboxGroupFilled(field.id);
    case "date":
      return dateFieldFilled(field.id);
    case "file":
      return isFileUploadFilled(field.id);
    case "textarea":
    case "number":
    case "email":
    case "url":
    case "tel":
      return inputByIdHasValue(field.id);
    case "text":
      if (isWorkdayMultiselectInput(field.id)) return multiselectHasValue(field.id);
      return inputByIdHasValue(field.id);
    default:
      return false;
  }
}

export async function extractQuestionsForm(options: {
  root?: Element | null;
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
  includeField?: (fieldEl: Element, root: Element) => boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const root = resolveFormRoot(options.root);
  if (!root) return [];

  const fields: BotFormField[] = [];
  const fieldEls = root.querySelectorAll('[data-automation-id^="formField-"]');

  for (const fieldEl of fieldEls) {
    if (options.includeField && !options.includeField(fieldEl, root)) continue;
    if (!isRequiredQuestionField(fieldEl)) continue;

    const label = questionLabel(fieldEl);
    if (!label) continue;

    const fileUpload = findFileUploadInField(fieldEl);
    if (fileUpload) {
      if (onlyInvalid && isFileUploadFilled(fileUpload.id)) continue;
      fields.push({
        id: fileUpload.id,
        label,
        type: "file",
        required: true,
        source: "question",
        description: /cover\s*letter/i.test(label) ? COVER_LETTER_FILE_DESCRIPTION : undefined,
      });
      continue;
    }

    const selectBtn = fieldEl.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
    const textInput = questionPlainInput(fieldEl);
    if (selectBtn?.id) {
      if (!(onlyInvalid && isSelectFilled(selectBtn.id))) {
        let selectOptions: string[] | undefined;
        if (loadSelectOptions) {
          selectOptions = await extractButtonListboxOptions(selectBtn.id, {
            field: label,
            buttonId: selectBtn.id,
          });
        }
        fields.push({
          id: selectBtn.id,
          label,
          type: "select",
          required: true,
          source: "question",
          options: selectOptions?.length ? selectOptions : undefined,
        });
      }
      if (!textInput) continue;
    }

    const multiselectInput = fieldEl.querySelector<HTMLInputElement>(
      '[data-automation-id="multiSelectContainer"] input[id], [data-automation-id="responsiveMonikerPrompt"] input[id]'
    );
    if (multiselectInput?.id) {
      if (onlyInvalid && multiselectHasValue(multiselectInput.id)) continue;
      if (isEducationMultiselectField(fieldEl)) {
        fields.push({
          id: multiselectInput.id,
          label,
          type: "text",
          required: true,
          source: "question",
        });
        continue;
      }
      let selectOptions: string[] | undefined;
      if (loadSelectOptions) {
        selectOptions = await extractMultiselectOptions(
          multiselectInput.id,
          { field: label, inputId: multiselectInput.id },
          multiselectSearchSeed(label)
        );
      }
      fields.push({
        id: multiselectInput.id,
        label,
        type: "multiselect",
        required: true,
        source: "question",
        options: selectOptions?.length ? selectOptions : undefined,
      });
      continue;
    }

    const radios = fieldEl.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    if (radios.length > 0) {
      const name = radios[0].name;
      if (!name) continue;
      if (onlyInvalid && radioGroupSelected(name)) continue;
      const radioOptions = [...radios].map((radio) => radioOptionLabel(radio, root)).filter(Boolean);
      fields.push({
        id: name,
        label,
        type: "radio",
        required: true,
        source: "question",
        options: radioOptions.length ? radioOptions : undefined,
      });
      continue;
    }

    const textarea = fieldEl.querySelector<HTMLTextAreaElement>("textarea[id]");
    if (textarea?.id) {
      if (onlyInvalid && inputByIdHasValue(textarea.id)) continue;
      fields.push({
        id: textarea.id,
        label,
        type: "textarea",
        required: true,
        source: "question",
      });
      continue;
    }

    const dateWrapper = fieldEl.querySelector<HTMLElement>(
      '[data-automation-id="dateInputWrapper"][id]'
    );
    if (dateWrapper?.id) {
      if (onlyInvalid && dateFieldFilled(dateWrapper.id)) continue;
      const hint = dateFieldHint(dateWrapper);
      fields.push({
        id: dateWrapper.id,
        label,
        type: "date",
        required: true,
        source: "question",
        options: hint ? [hint] : undefined,
      });
      continue;
    }

    const checkboxGroup = fieldEl.querySelector<HTMLFieldSetElement>(
      'fieldset[data-automation-id$="-CheckboxGroup"][id]'
    );
    if (checkboxGroup?.id) {
      if (onlyInvalid && checkboxGroupFilled(checkboxGroup.id)) continue;
      const inputs = [
        ...checkboxGroup.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not([disabled])'),
      ];
      const options = inputs.map((input) => checkboxOptionLabel(input, root)).filter(Boolean);
      fields.push({
        id: checkboxGroup.id,
        label,
        type: "checkbox",
        required: true,
        source: "question",
        options: options.length ? options : undefined,
      });
      continue;
    }

    if (textInput?.id) {
      if (onlyInvalid && inputByIdHasValue(textInput.id)) continue;
      fields.push({
        id: textInput.id,
        label,
        type: questionPlainInputType(textInput, label),
        required: true,
        source: "question",
      });
    }
  }

  console.log(LOG_PREFIX, "extracted fields", fields);
  return fields;
}

async function fillSelectAnswer(buttonId: string, answer: string, label: string): Promise<boolean> {
  const ctx: SelectLogContext = { field: label, buttonId };
  return fillButtonListbox(
    buttonId,
    (options) => pickAnswerOption(options, answer),
    false,
    ctx
  );
}

async function fillMultiselectAnswer(
  inputId: string,
  answer: string | string[],
  label: string
): Promise<boolean> {
  if (multiselectHasValue(inputId)) return true;
  const ctx: SelectLogContext = { field: label, inputId };
  const widgetId = await openMultiselect(inputId, ctx);
  if (!widgetId) return false;
  const values = (Array.isArray(answer) ? answer : [answer]).map(String).filter((v) => v.trim());
  for (const value of values) {
    if (!(await pickFromAssociatedMenu(widgetId, (options) => pickAnswerOption(options, value), false, ctx))) {
      return false;
    }
  }
  return multiselectHasValue(inputId);
}

async function fillTextAnswer(
  inputId: string,
  answer: string,
  label: string,
  asNumber = false
): Promise<void> {
  if (isWorkdayMultiselectInput(inputId)) {
    await fillSearchableMultiselect(inputId, answer, { field: label, inputId });
    return;
  }
  const value = asNumber ? numericAnswer(answer) : answer;
  if (fillInputById(inputId, value)) return;
  const el = document.getElementById(inputId);
  if (el instanceof HTMLInputElement) await typingText(el, value);
}

function fillRadioAnswer(
  name: string,
  answer: string,
  options?: string[],
  scope: ParentNode = document
): boolean {
  if (radioGroupSelected(name)) return true;
  const normalized = answer.trim().toLowerCase();
  const inputs = scope.querySelectorAll<HTMLInputElement>(`input[name="${name}"][type="radio"]`);
  for (const input of inputs) {
    const label = radioOptionLabel(input, scope).toLowerCase();
    const value = input.value.toLowerCase();
    if (
      label === normalized ||
      label.includes(normalized) ||
      normalized.includes(label) ||
      value === normalized
    ) {
      if (!input.checked) input.click();
      return input.checked;
    }
  }
  if (options?.length) {
    const pick = pickAnswerOption(options, answer);
    for (const input of inputs) {
      if (radioOptionLabel(input, scope).toLowerCase() === pick.toLowerCase()) {
        if (!input.checked) input.click();
        return input.checked;
      }
    }
  }
  return selectRadioByNameValue(name, String(inputs[inputs.length - 1]?.value ?? ""));
}

async function fillDateViaCalendar(wrapperId: string): Promise<boolean> {
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper) return false;
  const calendarBtn = wrapper.querySelector<HTMLElement>('[data-automation-id="dateIcon"]');
  if (!calendarBtn) return false;

  calendarBtn.click();
  await sleep(300);

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const todayBtn =
      document.querySelector<HTMLButtonElement>('[data-automation-id="datePickerSelectedToday"]') ??
      document.querySelector<HTMLButtonElement>(
        '[data-automation-id="datePicker"] [data-automation-id="datePickerDay"][aria-selected="true"]'
      );

    if (todayBtn) {
      todayBtn.click();
      await sleep(250);
      if (dateFieldFilled(wrapperId)) {
        commitWorkdayDateWrapper(wrapper);
        return true;
      }
    }

    const picker = document.querySelector('[data-automation-id="datePicker"]');
    if (picker) {
      const now = new Date();
      const mmdd =
        String(now.getMonth() + 1).padStart(2, "0") + String(now.getDate()).padStart(2, "0");
      const dayBtn = picker.querySelector<HTMLButtonElement>(`[data-uxi-datepicker-mmdd="${mmdd}"]`);
      if (dayBtn) {
        dayBtn.click();
        await sleep(250);
        if (dateFieldFilled(wrapperId)) {
          commitWorkdayDateWrapper(wrapper);
          return true;
        }
      }
    }

    await sleep(100);
  }

  commitWorkdayDateWrapper(wrapper);
  return dateFieldFilled(wrapperId);
}

async function fillDateAnswer(wrapperId: string, answer: string, label = ""): Promise<boolean> {
  const wrapper = document.getElementById(wrapperId);
  if (!wrapper) return false;

  if (dateFieldFilled(wrapperId)) return true;

  const monthInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionMonth-input"]'
  );
  const yearInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionYear-input"]'
  );
  const dayInput = wrapper.querySelector<HTMLInputElement>(
    '[data-automation-id="dateSectionDay-input"]'
  );

  if (monthInput?.id && yearInput?.id && !dayInput) {
    const parsed =
      parseMonthYearAnswer(answer) ??
      parseMonthYearAnswer(dateFieldHint(wrapper)) ??
      defaultMonthYearAnswer(label);
    const date = new Date(parseInt(parsed.year, 10), parseInt(parsed.month, 10) - 1, 1);
    return fillWorkdayDateWrapper(wrapper, date);
  }

  if (!monthInput?.id || !dayInput?.id || !yearInput?.id) return false;

  return fillWorkdayDateWrapper(wrapper, parseDateAnswer(answer));
}

async function fillDateAnswerWithFallback(
  wrapperId: string,
  answer: string,
  label = ""
): Promise<boolean> {
  if (await fillDateAnswer(wrapperId, answer, label)) return true;
  const wrapper = document.getElementById(wrapperId);
  if (wrapper && isMonthYearDateWrapper(wrapper)) return false;
  return fillDateViaCalendar(wrapperId);
}

function fillCheckboxGroupAnswer(
  groupId: string,
  answer: string | string[],
  options?: string[],
  scope: ParentNode = document
): boolean {
  if (checkboxGroupFilled(groupId)) return true;

  const group = document.getElementById(groupId);
  if (!group) return false;

  const rawValues = Array.isArray(answer) ? answer : [answer];
  const wanted = rawValues.map(normalizeChoice).filter(Boolean);
  if (wanted.length === 0 && options?.length) {
    wanted.push(normalizeChoice(pickAnswerOption(options, rawValues[0] ?? "")));
  }

  const inputs = [
    ...group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not([disabled])'),
  ];
  for (const input of inputs) {
    const label = normalizeChoice(checkboxOptionLabel(input, scope));
    const matched = wanted.some(
      (choice) => label === choice || label.includes(choice) || choice.includes(label)
    );
    if (matched && !input.checked) input.click();
  }

  if (!checkboxGroupFilled(groupId) && options?.length) {
    const pick = normalizeChoice(pickAnswerOption(options, String(answer)));
    for (const input of inputs) {
      if (normalizeChoice(checkboxOptionLabel(input, scope)) === pick && !input.checked) {
        input.click();
        break;
      }
    }
  }

  return checkboxGroupFilled(groupId);
}

export async function fillQuestionsForm(
  answers: Record<string, string | string[]>,
  fields: BotFormField[],
  scope: ParentNode = document
): Promise<void> {
  for (const field of fields) {
    if (field.type === "file") {
      fillFileUploadAnswer(field.id);
      continue;
    }

    const raw = answers[field.id];
    if (raw == null) continue;
    const answer = Array.isArray(raw) ? raw[0] ?? "" : raw;

    switch (field.type) {
      case "select":
        await fillSelectAnswer(field.id, answer, field.label);
        break;
      case "multiselect":
        await fillMultiselectAnswer(field.id, raw, field.label);
        break;
      case "radio":
        fillRadioAnswer(field.id, answer, field.options, scope);
        break;
      case "checkbox":
        fillCheckboxGroupAnswer(field.id, raw, field.options, scope);
        break;
      case "date":
        await fillDateAnswerWithFallback(field.id, answer, field.label);
        break;
      case "textarea":
        fillInputById(field.id, answer);
        break;
      case "number":
        await fillTextAnswer(field.id, answer, field.label, true);
        break;
      case "email":
      case "url":
      case "tel":
      case "text":
        await fillTextAnswer(field.id, answer, field.label);
        break;
    }
  }
}

export async function validateQuestionsForm(options: {
  root?: Element | null;
  includeField?: (fieldEl: Element, root: Element) => boolean;
} = {}): Promise<{ valid: boolean; missing: string[] }> {
  const fields = await extractQuestionsForm({
    root: options.root,
    loadSelectOptions: false,
    includeField: options.includeField,
  });
  if (fields.length === 0) {
    console.log(LOG_PREFIX, "validate — no required fields");
    return { valid: true, missing: [] };
  }

  const missing = fields.filter((f) => !isQuestionFieldFilled(f)).map((f) => f.id);
  const valid = missing.length === 0;
  console.log(LOG_PREFIX, "validate", { valid, missing, fieldCount: fields.length });
  return { valid, missing };
}
