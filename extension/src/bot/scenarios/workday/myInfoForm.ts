import type { BotProfileDetail } from "../../types";
import { fillInputById, inputByIdHasValue, multiselectHasValue, radioGroupSelected, selectRadioByNameValue } from "./dom";
import {
  fillButtonListbox,
  openMultiselect,
  pickCountryOption,
  pickFromAssociatedMenu,
  pickPhoneCodeOption,
  pickPhoneTypeOption,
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
const STATE_BUTTON_ID = "address--countryRegion";
const PHONE_TYPE_BUTTON_ID = "phoneNumber--phoneType";
const PHONE_CODE_INPUT_ID = "phoneNumber--countryPhoneCode";

function logSelectField(field: string, message: string, extra?: Record<string, unknown>): void {
  console.log(LOG_PREFIX, message, { field, ...extra });
}

async function fillSourceField(): Promise<boolean> {
  const ctx: SelectLogContext = { field: "How Did You Hear About Us?", inputId: SOURCE_INPUT_ID };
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
  logSelectField(ctx.field!, "fill select — done", { filled });
  return filled;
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
  return Boolean(document.querySelector('[data-automation-id="applyFlowMyInfoPage"]'));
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

  if (profile.firstName?.trim()) fillInputById("name--legalName--firstName", profile.firstName.trim());
  if (profile.lastName?.trim()) fillInputById("name--legalName--lastName", profile.lastName.trim());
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

function buttonFilled(buttonId: string): boolean {
  const btn = document.getElementById(buttonId);
  if (!(btn instanceof HTMLButtonElement)) return false;
  const text = (btn.textContent ?? "").trim();
  return text.length > 0 && !/^select one$/i.test(text);
}

export function myInformationFormValid(): boolean {
  const checks: Record<string, boolean> = {
    source: multiselectHasValue(SOURCE_INPUT_ID),
    previousWorker: radioGroupSelected(PREVIOUS_WORKER_NAME),
    country: buttonFilled(COUNTRY_BUTTON_ID),
    firstName: inputByIdHasValue("name--legalName--firstName"),
    lastName: inputByIdHasValue("name--legalName--lastName"),
    addressLine1: inputByIdHasValue("address--addressLine1"),
    city: inputByIdHasValue("address--city"),
    state: buttonFilled(STATE_BUTTON_ID),
    postalCode: inputByIdHasValue("address--postalCode"),
    phoneType: buttonFilled(PHONE_TYPE_BUTTON_ID),
    phoneCode: multiselectHasValue(PHONE_CODE_INPUT_ID),
    phoneNumber: inputByIdHasValue("phoneNumber--phoneNumber"),
  };

  const valid = Object.values(checks).every(Boolean);
  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => key);

  console.log(LOG_PREFIX, "validate", { valid, missing, checks });
  return valid;
}
