import { checkInputById, hasVisibleApplyFlowPage, inputCheckboxChecked } from "./dom";
import { buttonSelectFilled, fillButtonListbox, type SelectLogContext } from "./select";

const LOG_PREFIX = "[bot] workday voluntaryDisclosures";

const VETERAN_BUTTON_ID = "personalInfoUS--veteranStatus";
const GENDER_BUTTON_ID = "personalInfoUS--gender";
const HISPANIC_BUTTON_ID = "personalInfoUS--hispanicOrLatino";
const RACE_BUTTON_ID = "personalInfoUS--ethnicity";
const RACE_CHECKBOX_GROUP_ID = "personalInfoUS--ethnicityMulti";
const TERMS_CHECKBOX_ID = "termsAndConditions--acceptTermsAndAgreements";

export function hasVoluntaryDisclosuresPage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowVoluntaryDisclosuresPage");
}

function selectFilled(buttonId: string): boolean {
  return buttonSelectFilled(buttonId, undefined, true);
}

function formFieldEl(control: Element): Element | null {
  return control.closest('[data-automation-id^="formField-"]');
}

function fieldHasRequiredMarker(field: Element): boolean {
  if (field.querySelector('.requiredAsterisk, abbr[title="required"], abbr[class*="required"]')) {
    return true;
  }
  for (const label of field.querySelectorAll("label, legend")) {
    if (label.querySelector("abbr")?.textContent?.includes("*")) return true;
    if ((label.textContent ?? "").includes("*")) return true;
  }
  return Boolean(field.querySelector('[aria-required="true"]'));
}

function isRequiredControl(control: Element | null): boolean {
  if (!control) return false;
  if (control.getAttribute("aria-required") === "true") return true;

  const field = formFieldEl(control);
  if (!field) return false;
  return fieldHasRequiredMarker(field);
}

function listboxButtonRequired(buttonId: string): boolean {
  const btn = document.getElementById(buttonId);
  if (!btn) return false;
  const aria = btn.getAttribute("aria-label") ?? "";
  if (/\brequired\b/i.test(aria)) return true;
  return isRequiredControl(btn);
}

function checkboxGroupFilled(groupId: string): boolean {
  const group = document.getElementById(groupId);
  return Boolean(group?.querySelector('input[type="checkbox"]:checked'));
}

function checkboxOptionLabel(group: Element, input: HTMLInputElement): string {
  const label =
    group.querySelector(`label[for="${input.id}"]`) ??
    input.closest(".css-1utp272")?.querySelector("label");
  return (label?.textContent ?? "").trim();
}

export function pickVeteranOption(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("not a veteran"));
  return found ?? options[options.length - 1] ?? "";
}

export function pickGenderOption(options: string[]): string {
  const male = options.find((o) => /\bmale\b/i.test(o) && !/\bfemale\b/i.test(o));
  if (male) return male;
  const man = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return (ol === "man" || /\bman\b/.test(ol)) && !ol.includes("woman");
  });
  if (man) return man;
  return options[options.length - 1] ?? "";
}

export function pickHispanicOption(options: string[]): string {
  const exactNo = options.find((o) => o.trim().toLowerCase() === "no");
  if (exactNo) return exactNo;
  const no = options.find((o) => /\bno\b/i.test(o));
  if (no) return no;
  return options[options.length - 1] ?? "";
}

export function pickRaceOption(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("white"));
  return found ?? options[options.length - 1] ?? "";
}

async function fillSelectIfNeeded(
  buttonId: string,
  field: string,
  picker: (options: string[]) => string
): Promise<boolean> {
  if (selectFilled(buttonId)) return true;
  const ctx: SelectLogContext = { field, buttonId };
  return fillButtonListbox(buttonId, picker, false, ctx);
}

function fillRaceCheckboxGroup(groupId: string): boolean {
  if (checkboxGroupFilled(groupId)) return true;

  const group = document.getElementById(groupId);
  if (!group) return false;

  const inputs = [
    ...group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not([disabled])'),
  ];
  const options = inputs.map((input) => checkboxOptionLabel(group, input)).filter(Boolean);
  const pick = pickRaceOption(options);

  for (const input of inputs) {
    const label = checkboxOptionLabel(group, input);
    if (label === pick || label.toLowerCase().includes("white")) {
      if (!input.checked) input.click();
      return input.checked;
    }
  }

  return checkboxGroupFilled(groupId);
}

function buildValidationChecks(): Record<string, boolean> {
  const checks: Record<string, boolean> = {};

  if (document.getElementById(VETERAN_BUTTON_ID) && listboxButtonRequired(VETERAN_BUTTON_ID)) {
    checks.veteranStatus = selectFilled(VETERAN_BUTTON_ID);
  }
  if (document.getElementById(GENDER_BUTTON_ID) && listboxButtonRequired(GENDER_BUTTON_ID)) {
    checks.gender = selectFilled(GENDER_BUTTON_ID);
  }
  if (document.getElementById(HISPANIC_BUTTON_ID) && listboxButtonRequired(HISPANIC_BUTTON_ID)) {
    checks.hispanicOrLatino = selectFilled(HISPANIC_BUTTON_ID);
  }
  if (document.getElementById(RACE_BUTTON_ID) && listboxButtonRequired(RACE_BUTTON_ID)) {
    checks.race = selectFilled(RACE_BUTTON_ID);
  } else if (
    document.getElementById(RACE_CHECKBOX_GROUP_ID) &&
    isRequiredControl(document.getElementById(RACE_CHECKBOX_GROUP_ID))
  ) {
    checks.raceMulti = checkboxGroupFilled(RACE_CHECKBOX_GROUP_ID);
  }

  const terms = document.getElementById(TERMS_CHECKBOX_ID);
  if (terms && isRequiredControl(terms)) {
    checks.terms = inputCheckboxChecked(TERMS_CHECKBOX_ID);
  }

  return checks;
}

export async function fillVoluntaryDisclosuresForm(): Promise<void> {
  console.log(LOG_PREFIX, "fill form — start");

  if (listboxButtonRequired(VETERAN_BUTTON_ID)) {
    await fillSelectIfNeeded(VETERAN_BUTTON_ID, "Veteran status", pickVeteranOption);
  }
  if (listboxButtonRequired(GENDER_BUTTON_ID)) {
    await fillSelectIfNeeded(GENDER_BUTTON_ID, "Gender", pickGenderOption);
  }
  if (listboxButtonRequired(HISPANIC_BUTTON_ID)) {
    await fillSelectIfNeeded(HISPANIC_BUTTON_ID, "Hispanic or Latino", pickHispanicOption);
  }
  if (listboxButtonRequired(RACE_BUTTON_ID)) {
    await fillSelectIfNeeded(RACE_BUTTON_ID, "Race", pickRaceOption);
  } else if (isRequiredControl(document.getElementById(RACE_CHECKBOX_GROUP_ID))) {
    fillRaceCheckboxGroup(RACE_CHECKBOX_GROUP_ID);
  }

  const terms = document.getElementById(TERMS_CHECKBOX_ID);
  if (terms && isRequiredControl(terms) && !inputCheckboxChecked(TERMS_CHECKBOX_ID)) {
    checkInputById(TERMS_CHECKBOX_ID);
  }

  console.log(LOG_PREFIX, "fill form — done");
}

export function voluntaryDisclosuresFormValid(): boolean {
  const checks = buildValidationChecks();
  const valid = Object.keys(checks).length === 0 || Object.values(checks).every(Boolean);
  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => key);

  console.log(LOG_PREFIX, "validate", { valid, missing, checks });
  return valid;
}
