import type { BotProfileDetail } from "../../types";
import {
  commitWorkdayDateWrapper,
  dateWrapperIsValid,
  fillInputById,
  fillWorkdayDateWrapper,
  fixWorkdayDateWrapperIfNeeded,
  hasVisibleApplyFlowPage,
  inputByIdHasValue,
  sleep,
} from "./dom";
import { buttonSelectFilled, fillButtonListbox, type SelectLogContext } from "./select";

const LOG_PREFIX = "[bot] workday selfIdentify";

const LANGUAGE_BUTTON_ID = "selfIdentifiedDisabilityData--disabilityForm";
const NAME_INPUT_ID = "selfIdentifiedDisabilityData--name";
const DATE_WRAPPER_ID = "selfIdentifiedDisabilityData--dateSignedOn";

export function hasSelfIdentifyPage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowSelfIdentifyPage");
}

function getPageRoot(): Element | null {
  return document.querySelector('[data-automation-id="applyFlowSelfIdentifyPage"]');
}

function getDateWrapper(): Element | null {
  const root = getPageRoot();
  return (
    root?.querySelector(`#${DATE_WRAPPER_ID}`) ??
    root?.querySelector('[data-automation-id="dateInputWrapper"]') ??
    null
  );
}

function profileFullName(profile: BotProfileDetail): string {
  const parts = [profile.firstName?.trim(), profile.lastName?.trim()].filter(Boolean);
  return parts.join(" ");
}

function selectFilled(buttonId: string): boolean {
  return buttonSelectFilled(buttonId, undefined, true);
}

function pickEnglishOption(options: string[]): string {
  const found = options.find((o) => o.toLowerCase().includes("english"));
  return found ?? options[options.length - 1] ?? "";
}

function dateSignedOnFilled(): boolean {
  return dateWrapperIsValid(getDateWrapper());
}

function disabilityStatusSelected(): boolean {
  const group = getPageRoot()?.querySelector(
    '[data-automation-id="disabilityStatus-CheckboxGroup"]'
  );
  return Boolean(group?.querySelector('input[type="checkbox"]:checked'));
}

function checkDisabilityStatusNo(): boolean {
  const group = getPageRoot()?.querySelector(
    '[data-automation-id="disabilityStatus-CheckboxGroup"]'
  );
  if (!group) return false;

  for (const label of group.querySelectorAll("label")) {
    const text = (label.textContent ?? "").trim();
    if (!text.includes("No, I do not have a disability")) continue;

    const forId = label.getAttribute("for");
    const input =
      (forId ? document.getElementById(forId) : null) ??
      label.closest(".css-1utp272")?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (input instanceof HTMLInputElement) {
      if (!input.checked) input.click();
      return input.checked;
    }
  }
  return false;
}

async function fillTodayDateViaCalendar(dateWrapper: Element): Promise<boolean> {
  const calendarBtn = dateWrapper.querySelector<HTMLElement>('[data-automation-id="dateIcon"]');
  if (!calendarBtn) {
    console.error(LOG_PREFIX, "date calendar button not found");
    return false;
  }

  console.log(LOG_PREFIX, "opening date picker");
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
      console.log(LOG_PREFIX, "clicking today in date picker", {
        label: todayBtn.getAttribute("aria-label"),
      });
      todayBtn.click();
      await sleep(250);
      if (dateSignedOnFilled()) return true;
    }

    const picker = document.querySelector('[data-automation-id="datePicker"]');
    if (picker) {
      const now = new Date();
      const mmdd =
        String(now.getMonth() + 1).padStart(2, "0") + String(now.getDate()).padStart(2, "0");
      const dayBtn = picker.querySelector<HTMLButtonElement>(`[data-uxi-datepicker-mmdd="${mmdd}"]`);
      if (dayBtn) {
        console.log(LOG_PREFIX, "clicking date by mmdd", { mmdd });
        dayBtn.click();
        await sleep(250);
        if (dateSignedOnFilled()) return true;
      }
    }

    await sleep(100);
  }

  return false;
}

async function fillTodayDate(): Promise<boolean> {
  const dateWrapper = getDateWrapper();
  if (!dateWrapper) return false;

  if (dateSignedOnFilled()) return true;

  if (await fixWorkdayDateWrapperIfNeeded(dateWrapper)) return true;

  const now = new Date();
  console.log(LOG_PREFIX, "filling date via spinbuttons");
  if (await fillWorkdayDateWrapper(dateWrapper, now)) return true;

  await sleep(200);
  commitWorkdayDateWrapper(dateWrapper);
  if (dateSignedOnFilled()) return true;

  console.log(LOG_PREFIX, "filling date via calendar fallback");
  if (await fillTodayDateViaCalendar(dateWrapper)) {
    commitWorkdayDateWrapper(dateWrapper);
    if (dateSignedOnFilled()) return true;
    await fixWorkdayDateWrapperIfNeeded(dateWrapper);
  }

  await fillWorkdayDateWrapper(dateWrapper, now);
  return dateSignedOnFilled();
}

export async function fillSelfIdentifyForm(profile: BotProfileDetail): Promise<void> {
  console.log(LOG_PREFIX, "fill form — start");

  if (!selectFilled(LANGUAGE_BUTTON_ID)) {
    const ctx: SelectLogContext = { field: "Language", buttonId: LANGUAGE_BUTTON_ID };
    await fillButtonListbox(LANGUAGE_BUTTON_ID, pickEnglishOption, false, ctx);
  }

  const fullName = profileFullName(profile);
  if (fullName && !inputByIdHasValue(NAME_INPUT_ID)) {
    fillInputById(NAME_INPUT_ID, fullName);
  }

  await fillTodayDate();

  if (!disabilityStatusSelected()) {
    checkDisabilityStatusNo();
  }

  console.log(LOG_PREFIX, "fill form — done");
}

export function selfIdentifyFormValid(): boolean {
  const checks: Record<string, boolean> = {
    language: selectFilled(LANGUAGE_BUTTON_ID),
    name: inputByIdHasValue(NAME_INPUT_ID),
    date: dateSignedOnFilled(),
    disabilityStatus: disabilityStatusSelected(),
  };

  const valid = Object.values(checks).every(Boolean);
  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => key);

  console.log(LOG_PREFIX, "validate", { valid, missing, checks });
  return valid;
}
