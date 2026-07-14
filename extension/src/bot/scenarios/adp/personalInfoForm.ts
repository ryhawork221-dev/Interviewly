import type { BotProfileDetail } from "../../types";
import {
  ADP_PROFILE_INPUTS,
  buildProfileValues,
  isProfileFieldId,
} from "./profileMap";
import {
  fillSelect,
  inputHasValue,
  isWizardStep,
  mdfSelectHasValue,
  pickProfileState,
  pickUnitedStates,
  typeTextIncrementally,
} from "./dom";
import { ADP_WIZARD_STEPS } from "./scenes/constants";

const REQUIRED_TEXT_IDS = [
  ADP_PROFILE_INPUTS.personalFirstName,
  ADP_PROFILE_INPUTS.personalLastName,
  ADP_PROFILE_INPUTS.personalMobile,
  ADP_PROFILE_INPUTS.personalHomePhone,
  ADP_PROFILE_INPUTS.addressLine1,
  ADP_PROFILE_INPUTS.city,
  ADP_PROFILE_INPUTS.postalCode,
] as const;

const MDF_SELECT_IDS = new Set<string>([
  ADP_PROFILE_INPUTS.country,
  ADP_PROFILE_INPUTS.state,
]);

export function hasPersonalInfoStep(): boolean {
  if (isWizardStep(ADP_WIZARD_STEPS.personalInformation)) return true;
  return (
    document.getElementById("personalInfomationFirstName") != null &&
    !document.querySelector(".upload-resume-view") &&
    !document.querySelector(".quesitions-container") &&
    !document.querySelector(".applicationvsid-main-container")
  );
}

export async function fillPersonalInfoForm(profile: BotProfileDetail): Promise<void> {
  await fillSelect(ADP_PROFILE_INPUTS.country, pickUnitedStates, { force: true });

  const stateValue = profile.county?.trim() + " - " + profile.state?.trim();  // NY - New York
  if (stateValue) {
    await fillSelect(
      ADP_PROFILE_INPUTS.state,
      (options) => pickProfileState(options, stateValue),
      { force: true }
    );
  }

  const values = buildProfileValues(profile);
  for (const [id, value] of Object.entries(values)) {
    if (!isProfileFieldId(id)) continue;
    if (MDF_SELECT_IDS.has(id)) continue;
    if (id === ADP_PROFILE_INPUTS.personalEmail) continue;
    const el = document.getElementById(id);
    if (!(el instanceof HTMLInputElement)) continue;
    if (el.disabled) continue;
    await typeTextIncrementally(el, value);
  }
}

export function personalInfoFormValid(): boolean {
  if (!mdfSelectHasValue(ADP_PROFILE_INPUTS.country)) return false;
  if (!mdfSelectHasValue(ADP_PROFILE_INPUTS.state)) return false;
  for (const id of REQUIRED_TEXT_IDS) {
    if (!document.getElementById(id)) continue;
    if (!inputHasValue(id)) return false;
  }
  return true;
}
