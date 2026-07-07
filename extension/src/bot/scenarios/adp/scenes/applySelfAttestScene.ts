import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import { clickWizardNext, fillSelfAttest, selfAttestValid } from "../dom";
import { profileFullName } from "../profileMap";

const VALIDATE_DELAY_MS = 1000;

/** ADP apply wizard — Self-Attest & Submit step. */
export class AdpApplySelfAttestScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    const fullName = profileFullName(config.profileDetail);
    if (!fullName) throw new Error("Profile name missing for electronic signature");
    await fillSelfAttest(fullName);
  }

  async validate(): Promise<boolean> {
    const config = loadPageConfig();
    if (!config) return false;
    return selfAttestValid(profileFullName(config.profileDetail));
  }

  async next(): Promise<void> {
    if (!clickWizardNext()) throw new Error("ADP Submit Application button not found");
  }
}

export const adpApplySelfAttestScene = new AdpApplySelfAttestScene();
