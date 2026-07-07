import {
  checkboxCheckedByName,
  checkByName,
  clickSdfRadio,
  fillSelect,
  isWizardStep,
  mdfSelectHasValue,
  pickMaleGender,
  pickNotHispanicEthnicity,
  sdfRadioChecked,
} from "./dom";
import { ADP_WIZARD_STEPS } from "./scenes/constants";

export function hasVsidStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.voluntarySelfId)) return true;
  return document.querySelector(".applicationvsid-main-container") != null;
}

function hasElement(id: string): boolean {
  return document.getElementById(id) != null;
}

function hasRadioGroup(ids: string[]): boolean {
  return ids.some((id) => hasElement(id));
}

function hasCheckboxByName(name: string): boolean {
  return document.querySelector(`input[name="${CSS.escape(name)}"]`) != null;
}

export async function fillVsidForm(): Promise<void> {
  if (hasElement("vsidGender")) {
    await fillSelect("vsidGender", pickMaleGender);
  }
  if (hasElement("vsidEthinicity")) {
    await fillSelect("vsidEthinicity", pickNotHispanicEthnicity);
  }

  if (hasRadioGroup(["veteranStatusIdYes", "veteranStatusIdNo", "veteranStatusIdDecline"])) {
    if (!sdfRadioChecked("veteranStatusIdNo")) {
      clickSdfRadio("veteranStatusIdNo");
    }
  }

  if (hasCheckboxByName("disabilityStatusCheck")) {
    checkByName("disabilityStatusCheck");
    await new Promise((r) => setTimeout(r, 300));
  }

  if (hasRadioGroup(["disabilityStatusIdYes", "disabilityStatusIdNo", "disabilityStatusIdDecline"])) {
    if (!sdfRadioChecked("disabilityStatusIdNo")) {
      clickSdfRadio("disabilityStatusIdNo");
    }
  }
}

export function vsidFormValid(): boolean {
  if (hasElement("vsidGender") && !mdfSelectHasValue("vsidGender")) return false;
  if (hasElement("vsidEthinicity") && !mdfSelectHasValue("vsidEthinicity")) return false;
  if (
    hasRadioGroup(["veteranStatusIdYes", "veteranStatusIdNo", "veteranStatusIdDecline"]) &&
    !sdfRadioChecked("veteranStatusIdNo")
  ) {
    return false;
  }
  if (hasCheckboxByName("disabilityStatusCheck") && !checkboxCheckedByName("disabilityStatusCheck")) {
    return false;
  }
  if (
    hasRadioGroup(["disabilityStatusIdYes", "disabilityStatusIdNo", "disabilityStatusIdDecline"]) &&
    !sdfRadioChecked("disabilityStatusIdNo")
  ) {
    return false;
  }
  return true;
}
