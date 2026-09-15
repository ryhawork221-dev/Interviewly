import {
  checkInputById,
  hasVisibleApplyFlowPage,
  inputCheckboxChecked,
  multiselectHasValue,
} from "./dom";
import {
  buttonSelectFilled,
  fillButtonListbox,
  normalizeText,
  openMultiselect,
  pickFromAssociatedMenu,
  type SelectLogContext,
} from "./select";

const LOG_PREFIX = "[bot] workday voluntaryDisclosures";

/** Legacy US-locale IDs kept as fallbacks when formField lookup fails. */
const LEGACY_IDS = {
  veteranStatus: "personalInfoUS--veteranStatus",
  gender: "personalInfoUS--gender",
  hispanicOrLatino: "personalInfoUS--hispanicOrLatino",
  ethnicity: "personalInfoUS--ethnicity",
  ethnicityMulti: "personalInfoUS--ethnicityMulti",
  nationality: "personalInfoUS--nationality",
  terms: "termsAndConditions--acceptTermsAndAgreements",
} as const;

const NATIONALITY_EXACT = [
  "united states of america",
  "united states",
  "usa",
  "us",
] as const;

type ListboxControl = { kind: "listbox"; id: string; el: HTMLButtonElement };
type MultiselectControl = { kind: "multiselect"; id: string; el: HTMLInputElement };
type CheckboxGroupControl = { kind: "checkboxGroup"; id: string; el: Element };
type CheckboxControl = { kind: "checkbox"; id: string; el: HTMLInputElement };
type FieldControl = ListboxControl | MultiselectControl | CheckboxGroupControl | CheckboxControl;

export function hasVoluntaryDisclosuresPage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowVoluntaryDisclosuresPage");
}

function getPageRoot(): Element | null {
  return document.querySelector('[data-automation-id="applyFlowVoluntaryDisclosuresPage"]');
}

function formFieldEl(control: Element): Element | null {
  return control.closest('[data-automation-id^="formField-"]');
}

function formFieldBySuffix(suffix: string): Element | null {
  const root = getPageRoot();
  return (
    root?.querySelector(`[data-automation-id="formField-${suffix}"]`) ??
    document.querySelector(`[data-automation-id="formField-${suffix}"]`)
  );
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

  const aria = control.getAttribute("aria-label") ?? "";
  if (/\brequired\b/i.test(aria)) return true;

  const field = formFieldEl(control);
  if (!field) return false;
  return fieldHasRequiredMarker(field);
}

function selectFilled(buttonId: string): boolean {
  return buttonSelectFilled(buttonId, undefined, true);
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

function resolveListboxInField(field: Element | null, legacyId?: string): ListboxControl | null {
  const btn =
    field?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]') ??
    (legacyId ? document.getElementById(legacyId) : null);
  if (!(btn instanceof HTMLButtonElement) || !btn.id) return null;
  return { kind: "listbox", id: btn.id, el: btn };
}

function resolveMultiselectInField(
  field: Element | null,
  legacyId?: string
): MultiselectControl | null {
  const input =
    field?.querySelector<HTMLInputElement>(
      '[data-automation-id="multiSelectContainer"] input[id], [data-automation-id="responsiveMonikerPrompt"] input[id]'
    ) ?? (legacyId ? document.getElementById(legacyId) : null);
  if (!(input instanceof HTMLInputElement) || !input.id) return null;
  if (
    !input.closest(
      '[data-automation-id="multiSelectContainer"], [data-automation-id="responsiveMonikerPrompt"]'
    )
  ) {
    return null;
  }
  return { kind: "multiselect", id: input.id, el: input };
}

function resolveCheckboxGroupInField(
  field: Element | null,
  legacyId?: string
): CheckboxGroupControl | null {
  if (legacyId) {
    const legacy = document.getElementById(legacyId);
    if (legacy?.querySelector('input[type="checkbox"]')) {
      return { kind: "checkboxGroup", id: legacy.id, el: legacy };
    }
  }
  if (!field) return null;

  const checkboxes = field.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  if (checkboxes.length === 0) return null;

  const withId =
    [...field.querySelectorAll<HTMLElement>("[id]")].find((el) =>
      el.querySelector('input[type="checkbox"]')
    ) ?? null;
  if (!withId?.id) return null;
  return { kind: "checkboxGroup", id: withId.id, el: withId };
}

function resolveGender(): ListboxControl | null {
  return resolveListboxInField(formFieldBySuffix("gender"), LEGACY_IDS.gender);
}

function resolveVeteran(): ListboxControl | null {
  return resolveListboxInField(formFieldBySuffix("veteranStatus"), LEGACY_IDS.veteranStatus);
}

function resolveHispanic(): ListboxControl | null {
  return resolveListboxInField(formFieldBySuffix("hispanicOrLatino"), LEGACY_IDS.hispanicOrLatino);
}

/** Race/Ethnicity may be a listbox, checkbox group, or multiselect depending on locale. */
function resolveRace(): ListboxControl | MultiselectControl | CheckboxGroupControl | null {
  const field =
    formFieldBySuffix("ethnicity") ??
    formFieldBySuffix("raceEthnicity") ??
    formFieldBySuffix("race");
  return (
    resolveListboxInField(field, LEGACY_IDS.ethnicity) ??
    resolveMultiselectInField(field) ??
    resolveCheckboxGroupInField(field, LEGACY_IDS.ethnicityMulti)
  );
}

function resolveDisability(): MultiselectControl | ListboxControl | CheckboxGroupControl | null {
  const field =
    formFieldBySuffix("disabilities") ??
    formFieldBySuffix("disability") ??
    formFieldBySuffix("personWithDisability");
  return (
    resolveMultiselectInField(field) ??
    resolveListboxInField(field) ??
    resolveCheckboxGroupInField(field)
  );
}

function resolveNationality(): ListboxControl | null {
  const field = formFieldBySuffix("nationality") ?? formFieldBySuffix("primaryNationality");
  return resolveListboxInField(field, LEGACY_IDS.nationality);
}

function resolveTerms(): CheckboxControl | null {
  const field = formFieldBySuffix("acceptTermsAndAgreements");
  const input =
    field?.querySelector<HTMLInputElement>('input[type="checkbox"]') ??
    document.getElementById(LEGACY_IDS.terms);
  if (!(input instanceof HTMLInputElement) || !input.id) return null;
  return { kind: "checkbox", id: input.id, el: input };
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
  if (found) return found;
  const preferNot = options.find((o) =>
    /prefer not|decline to|do not wish|rather not|prefer not to answer/i.test(o)
  );
  if (preferNot) return preferNot;
  return options[options.length - 1] ?? "";
}

export function pickDisabilityOption(options: string[]): string {
  const preferNot = options.find((o) =>
    /prefer not|decline to|do not wish|rather not|prefer not to answer/i.test(o)
  );
  if (preferNot) return preferNot;
  const no = options.find((o) =>
    /no(,| disability)|do not have a disability|not disabled|i do not have/i.test(o)
  );
  if (no) return no;
  return options[options.length - 1] ?? "";
}

/** Exact match only — avoid "United States Minor Outlying Islands" / "United Kingdom". */
export function pickNationalityOption(options: string[]): string {
  for (const wanted of NATIONALITY_EXACT) {
    const found = options.find((o) => normalizeText(o) === wanted);
    if (found) return found;
  }
  return "";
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

async function fillMultiselectIfNeeded(
  inputId: string,
  field: string,
  picker: (options: string[]) => string
): Promise<boolean> {
  if (multiselectHasValue(inputId)) return true;
  const ctx: SelectLogContext = { field, inputId };
  const widgetId = await openMultiselect(inputId, ctx);
  if (!widgetId) return false;
  if (!(await pickFromAssociatedMenu(widgetId, picker, false, ctx))) return false;
  return multiselectHasValue(inputId);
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

function controlFilled(control: FieldControl): boolean {
  if (control.kind === "listbox") return selectFilled(control.id);
  if (control.kind === "multiselect") return multiselectHasValue(control.id);
  if (control.kind === "checkboxGroup") return checkboxGroupFilled(control.id);
  return inputCheckboxChecked(control.id);
}

async function fillRequiredControl(
  control: FieldControl,
  field: string,
  picker: (options: string[]) => string
): Promise<void> {
  if (!isRequiredControl(control.el)) return;
  if (controlFilled(control)) return;

  if (control.kind === "listbox") {
    await fillSelectIfNeeded(control.id, field, picker);
    return;
  }
  if (control.kind === "multiselect") {
    await fillMultiselectIfNeeded(control.id, field, picker);
    return;
  }
  if (control.kind === "checkboxGroup") {
    fillRaceCheckboxGroup(control.id);
  }
}

function buildValidationChecks(): Record<string, boolean> {
  const checks: Record<string, boolean> = {};

  const veteran = resolveVeteran();
  if (veteran && isRequiredControl(veteran.el)) {
    checks.veteranStatus = controlFilled(veteran);
  }

  const gender = resolveGender();
  if (gender && isRequiredControl(gender.el)) {
    checks.gender = controlFilled(gender);
  }

  const hispanic = resolveHispanic();
  if (hispanic && isRequiredControl(hispanic.el)) {
    checks.hispanicOrLatino = controlFilled(hispanic);
  }

  const race = resolveRace();
  if (race && isRequiredControl(race.el)) {
    checks.race = controlFilled(race);
  }

  const disability = resolveDisability();
  if (disability && isRequiredControl(disability.el)) {
    checks.disability = controlFilled(disability);
  }

  const nationality = resolveNationality();
  if (nationality && isRequiredControl(nationality.el)) {
    checks.nationality = controlFilled(nationality);
  }

  const terms = resolveTerms();
  if (terms && isRequiredControl(terms.el)) {
    checks.terms = controlFilled(terms);
  }

  return checks;
}

export async function fillVoluntaryDisclosuresForm(): Promise<void> {
  console.log(LOG_PREFIX, "fill form — start");

  const gender = resolveGender();
  const race = resolveRace();
  const disability = resolveDisability();
  const nationality = resolveNationality();
  console.log(LOG_PREFIX, "resolved fields", {
    gender: gender ? { id: gender.id, kind: gender.kind, required: isRequiredControl(gender.el) } : null,
    race: race ? { id: race.id, kind: race.kind, required: isRequiredControl(race.el) } : null,
    disability: disability
      ? { id: disability.id, kind: disability.kind, required: isRequiredControl(disability.el) }
      : null,
    nationality: nationality
      ? { id: nationality.id, kind: nationality.kind, required: isRequiredControl(nationality.el) }
      : null,
    veteran: (() => {
      const v = resolveVeteran();
      return v ? { id: v.id, required: isRequiredControl(v.el) } : null;
    })(),
  });

  const veteran = resolveVeteran();
  if (veteran) await fillRequiredControl(veteran, "Veteran status", pickVeteranOption);

  if (gender) await fillRequiredControl(gender, "Gender", pickGenderOption);

  const hispanic = resolveHispanic();
  if (hispanic) await fillRequiredControl(hispanic, "Hispanic or Latino", pickHispanicOption);

  if (race) await fillRequiredControl(race, "Race/Ethnicity", pickRaceOption);

  if (disability) await fillRequiredControl(disability, "Disability", pickDisabilityOption);

  if (nationality) {
    await fillRequiredControl(nationality, "Primary Nationality", pickNationalityOption);
  }

  const terms = resolveTerms();
  if (terms && isRequiredControl(terms.el) && !controlFilled(terms)) {
    checkInputById(terms.id);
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
