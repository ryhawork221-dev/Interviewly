import type { BotSceneHandler } from "../../base";
import { clickPrivacyConsent, hasPrivacyDialog } from "../dom";

const VALIDATE_DELAY_MS = 300;

/** ADP privacy policy consent dialog — click Consent & Continue. */
export class AdpPrivacyPolicyScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasPrivacyDialog();
  }

  async next(): Promise<void> {
    if (!clickPrivacyConsent()) throw new Error("ADP privacy Consent & Continue button not found");
  }
}

export const adpPrivacyPolicyScene = new AdpPrivacyPolicyScene();
