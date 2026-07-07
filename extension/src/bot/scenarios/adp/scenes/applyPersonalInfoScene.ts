import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickWizardNext } from "../dom";
import { fillPersonalInfoForm, hasPersonalInfoStep, personalInfoFormValid } from "../personalInfoForm";

const VALIDATE_DELAY_MS = 2000;

/** ADP apply wizard — Personal Information step. */
export class AdpApplyPersonalInfoScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!hasPersonalInfoStep()) return;
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    await fillPersonalInfoForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    if (!hasPersonalInfoStep()) return false;
    return personalInfoFormValid();
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP wizard Next button not found");
  }
}

export const adpApplyPersonalInfoScene = new AdpApplyPersonalInfoScene();
