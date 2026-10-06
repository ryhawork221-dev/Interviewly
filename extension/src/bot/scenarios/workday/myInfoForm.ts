import type { BotProfileDetail } from "../../types";
import { fillInputById, hasVisibleApplyFlowPage, inputByIdHasValue, multiselectHasValue, radioGroupSelected, selectRadioByNameValue } from "./dom";
import {
  buttonSelectFilled,
  fillSourceButtonListbox,
  fillButtonListbox,
  openMultiselect,
  pickCountryOption,
  pickFromAssociatedMenu,
  pickPhoneCodeOption,
  pickPhoneTypeOption,
  pickPrefixOption,
  pickSourceFirstStep,
  pickSourceSecondStep,
  pickStateOption,
  waitForSecondStepAssociatedMenu,
  type SelectLogContext,
} from "./select";

const LOG_PREFIX = "[bot] workday myInformation";

const SOURCE_INPUT_ID = "source--source";
const PREVIOUS_WORKER_NAME = "candidateIsPreviousWorker";
const COUNTRY_BUTTON_ID = "country--country";
const PREFIX_BUTTON_ID = "name--legalName--title";
const STATE_BUTTON_ID = "address--countryRegion";
const COUNTY_INPUT_ID = "address--regionSubdivision1";
const EMAIL_INPUT_ID = "emailAddress--emailAddress";
const PHONE_TYPE_BUTTON_ID = "phoneNumber--phoneType";
const PHONE_CODE_INPUT_ID = "phoneNumber--countryPhoneCode";

function logSelectField(field: string, message: string, extra?: Record<string, unknown>): void {
  console.log(LOG_PREFIX, message, { field, ...extra });
}

type SourceFieldKind = "listbox" | "multiselect";

function getSourceFieldKind(): SourceFieldKind | null {
  const el = document.getElementById(SOURCE_INPUT_ID);
  if (!el) return null;
  if (el instanceof HTMLButtonElement && el.getAttribute("aria-haspopup") === "listbox") {
    return "listbox";
  }
  if (el.closest('[data-automation-id="multiSelectContainer"]')) {
    return "multiselect";
  }
  return null;
}

function sourceFieldFilled(): boolean {
  const kind = getSourceFieldKind();
  if (kind === "listbox") return buttonSelectFilled(SOURCE_INPUT_ID, undefined, true);
  if (kind === "multiselect") return multiselectHasValue(SOURCE_INPUT_ID);
  return multiselectHasValue(SOURCE_INPUT_ID) || buttonSelectFilled(SOURCE_INPUT_ID, undefined, true);
}

async function fillSourceMultiselect(ctx: SelectLogContext): Promise<boolean> {
  logSelectField(ctx.field!, "fill select — start");

  if (multiselectHasValue(SOURCE_INPUT_ID)) {
    logSelectField(ctx.field!, "fill select — skip: already filled");
    return true;
  }

  const widgetId = await openMultiselect(SOURCE_INPUT_ID, ctx);
  if (!widgetId) {
    logSelectField(ctx.field!, "fill select — fail: could not open multiselect");
    return false;
  }

  if (!(await pickFromAssociatedMenu(widgetId, pickSourceFirstStep, false, ctx))) {
    logSelectField(ctx.field!, "fill select — fail: first step pick failed");
    return false;
  }

  const secondStep = await waitForSecondStepAssociatedMenu(widgetId, ctx);
  if (secondStep) {
    logSelectField(ctx.field!, "fill select — second step menu open");
    if (!(await pickFromAssociatedMenu(widgetId, pickSourceSecondStep, false, ctx))) {
      logSelectField(ctx.field!, "fill select — fail: second step pick failed");
      return false;
    }
  } else {
    logSelectField(ctx.field!, "fill select — single step (no second menu appeared)");
  }

  const filled = multiselectHasValue(SOURCE_INPUT_ID);
  logSelectField(ctx.field!, "fill select — done", { filled, kind: "multiselect" });
  return filled;
}

async function fillSourceField(): Promise<boolean> {
  const ctx: SelectLogContext = { field: "How Did You Hear About Us?", inputId: SOURCE_INPUT_ID };
  const kind = getSourceFieldKind();

  if (sourceFieldFilled()) {
    logSelectField(ctx.field!, "fill select — skip: already filled", { kind });
    return true;
  }

  if (kind === "listbox") {
    logSelectField(ctx.field!, "fill select — listbox button", { buttonId: SOURCE_INPUT_ID });
    const filled = await fillSourceButtonListbox(SOURCE_INPUT_ID, {
      ...ctx,
      buttonId: SOURCE_INPUT_ID,
    });
    logSelectField(ctx.field!, "fill select — done", { filled, kind: "listbox" });
    return filled;
  }

  if (kind === "multiselect") {
    return fillSourceMultiselect(ctx);
  }

  logSelectField(ctx.field!, "fill select — fail: source field not found");
  return false;
}

async function fillCountryPhoneCode(): Promise<boolean> {
  const ctx: SelectLogContext = { field: "Country Phone Code", inputId: PHONE_CODE_INPUT_ID };
  logSelectField(ctx.field!, "fill select — start");

  if (multiselectHasValue(PHONE_CODE_INPUT_ID)) {
    logSelectField(ctx.field!, "fill select — skip: already filled");
    return true;
  }

  const widgetId = await openMultiselect(PHONE_CODE_INPUT_ID, ctx);
  if (!widgetId) {
    logSelectField(ctx.field!, "fill select — fail: could not open multiselect");
    return false;
  }

  if (!(await pickFromAssociatedMenu(widgetId, pickPhoneCodeOption, false, ctx))) {
    logSelectField(ctx.field!, "fill select — fail: pick failed");
    return false;
  }

  const filled = multiselectHasValue(PHONE_CODE_INPUT_ID);
  logSelectField(ctx.field!, "fill select — done", { filled });
  return filled;
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

export function hasMyInformationPage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowMyInfoPage");
}

export async function fillMyInformationForm(profile: BotProfileDetail): Promise<void> {
  console.log(LOG_PREFIX, "fill form — start");

  await fillSourceField();

  if (!radioGroupSelected(PREVIOUS_WORKER_NAME, "false")) {
    selectRadioByNameValue(PREVIOUS_WORKER_NAME, "false");
  }

  {
    const ctx: SelectLogContext = { field: "Country", buttonId: COUNTRY_BUTTON_ID };
    logSelectField(ctx.field!, "fill select — start");
    const ok = await fillButtonListbox(COUNTRY_BUTTON_ID, pickCountryOption, false, ctx);
    logSelectField(ctx.field!, "fill select — done", { ok });
  }

  if (fieldExists(PREFIX_BUTTON_ID)) {
    const ctx: SelectLogContext = { field: "Prefix", buttonId: PREFIX_BUTTON_ID };
    logSelectField(ctx.field!, "fill select — start");
    const ok = await fillButtonListbox(PREFIX_BUTTON_ID, pickPrefixOption, false, ctx);
    logSelectField(ctx.field!, "fill select — done", { ok });
  }

  if (profile.firstName?.trim()) fillInputById("name--legalName--firstName", profile.firstName.trim());
  fillMiddleName(profile.middleName);
  if (profile.lastName?.trim()) fillInputById("name--legalName--lastName", profile.lastName.trim());
  if (profile.email?.trim()) fillInputById(EMAIL_INPUT_ID, profile.email.trim());
  if (profile.addressLine1?.trim()) fillInputById("address--addressLine1", profile.addressLine1.trim());
  if (profile.city?.trim()) fillInputById("address--city", profile.city.trim());

  if (profile.state?.trim()) {
    const state = profile.state.trim();
    const ctx: SelectLogContext = { field: "State", buttonId: STATE_BUTTON_ID };
    logSelectField(ctx.field!, "fill select — start", { profileState: state });
    const ok = await fillButtonListbox(
      STATE_BUTTON_ID,
      (options) => pickStateOption(options, state),
      true,
      ctx
    );
    logSelectField(ctx.field!, "fill select — done", { ok, profileState: state });
  }

  if (profile.zipCode?.trim()) fillInputById("address--postalCode", profile.zipCode.trim());

  if (profile.county?.trim()) fillInputById(COUNTY_INPUT_ID, profile.county.trim());

  {
    const ctx: SelectLogContext = { field: "Phone Device Type", buttonId: PHONE_TYPE_BUTTON_ID };
    logSelectField(ctx.field!, "fill select — start");
    const ok = await fillButtonListbox(PHONE_TYPE_BUTTON_ID, pickPhoneTypeOption, false, ctx);
    logSelectField(ctx.field!, "fill select — done", { ok });
  }

  await fillCountryPhoneCode();

  if (profile.phone?.trim()) {
    fillInputById("phoneNumber--phoneNumber", normalizePhone(profile.phone.trim()));
  }

  console.log(LOG_PREFIX, "fill form — done");
}

const MIDDLE_NAME_INPUT_ID = "name--legalName--middleName";
const MIDDLE_NAME_FALLBACK = "NA";

function middleNameRequired(): boolean {
  return document.getElementById(MIDDLE_NAME_INPUT_ID)?.getAttribute("aria-required") === "true";
}

/** Profile middle name; required fields with no profile value get "NA". */
function fillMiddleName(middleName?: string): void {
  if (!fieldExists(MIDDLE_NAME_INPUT_ID) || inputByIdHasValue(MIDDLE_NAME_INPUT_ID)) return;
  const value = middleName?.trim() || (middleNameRequired() ? MIDDLE_NAME_FALLBACK : "");
  if (value) fillInputById(MIDDLE_NAME_INPUT_ID, value);
}

function buttonFilled(buttonId: string): boolean {
  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) return false;
  const text = (btn.textContent ?? "").trim();
  return text.length > 0 && !/^select one$/i.test(text);
}

function myInfoPageRoot(): Element | null {
  return document.querySelector('[data-automation-id="applyFlowMyInfoPage"]');
}

function fieldExists(id: string): boolean {
  return Boolean(document.getElementById(id));
}

function radioGroupExists(name: string): boolean {
  const root = myInfoPageRoot();
  return Boolean(root?.querySelector(`input[name="${name}"]`));
}

export function myInformationFormValid(): boolean {
  const checks: Record<string, boolean> = {};

  if (getSourceFieldKind()) {
    checks.source = sourceFieldFilled();
  }
  if (radioGroupExists(PREVIOUS_WORKER_NAME)) {
    checks.previousWorker = radioGroupSelected(PREVIOUS_WORKER_NAME);
  }
  if (fieldExists(COUNTRY_BUTTON_ID)) {
    checks.country = buttonFilled(COUNTRY_BUTTON_ID);
  }
  if (fieldExists(PREFIX_BUTTON_ID)) {
    checks.prefix = buttonFilled(PREFIX_BUTTON_ID);
  }
  if (fieldExists("name--legalName--firstName")) {
    checks.firstName = inputByIdHasValue("name--legalName--firstName");
  }
  if (fieldExists(MIDDLE_NAME_INPUT_ID) && middleNameRequired()) {
    checks.middleName = inputByIdHasValue(MIDDLE_NAME_INPUT_ID);
  }
  if (fieldExists("name--legalName--lastName")) {
    checks.lastName = inputByIdHasValue("name--legalName--lastName");
  }
  if (fieldExists(EMAIL_INPUT_ID)) {
    checks.email = inputByIdHasValue(EMAIL_INPUT_ID);
  }
  if (fieldExists("address--addressLine1")) {
    checks.addressLine1 = inputByIdHasValue("address--addressLine1");
  }
  if (fieldExists("address--city")) {
    checks.city = inputByIdHasValue("address--city");
  }
  if (fieldExists(STATE_BUTTON_ID)) {
    checks.state = buttonFilled(STATE_BUTTON_ID);
  }
  if (fieldExists("address--postalCode")) {
    checks.postalCode = inputByIdHasValue("address--postalCode");
  }
  if (fieldExists(COUNTY_INPUT_ID)) {
    checks.county = inputByIdHasValue(COUNTY_INPUT_ID);
  }
  if (fieldExists(PHONE_TYPE_BUTTON_ID)) {
    checks.phoneType = buttonFilled(PHONE_TYPE_BUTTON_ID);
  }
  if (fieldExists(PHONE_CODE_INPUT_ID)) {
    checks.phoneCode = multiselectHasValue(PHONE_CODE_INPUT_ID);
  }
  if (fieldExists("phoneNumber--phoneNumber")) {
    checks.phoneNumber = inputByIdHasValue("phoneNumber--phoneNumber");
  }

  const valid = Object.keys(checks).length > 0 && Object.values(checks).every(Boolean);
  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => key);

  console.log(LOG_PREFIX, "validate", { valid, missing, checks });
  return valid;
}
