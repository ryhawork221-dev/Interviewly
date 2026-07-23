import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickRegistrationDetailsSubmit,
  fillRegistrationDetailsForm,
  isRegistrationDetailsPage,
  registrationDetailsFormValid,
} from "../dom";

const VALIDATE_DELAY_MS = 500;

/**
 * `/AuthCode/Register` — "Almost there!" first/last (+ phone / privacy when shown),
 * then Create account.
 */
export class UltiproRegistrationDetailsScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 12;

  async make(): Promise<void> {
    if (!isRegistrationDetailsPage()) return;
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillRegistrationDetailsForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    if (!isRegistrationDetailsPage()) return true;
    return registrationDetailsFormValid();
  }

  async next(): Promise<void> {
    if (!isRegistrationDetailsPage()) return;
    console.log("[bot] Ultipro registrationDetails — Create account");
    if (!clickRegistrationDetailsSubmit()) {
      throw new Error("UltiPro Create account button not found or still disabled");
    }
  }
}

export const ultiproRegistrationDetailsScene = new UltiproRegistrationDetailsScene();
