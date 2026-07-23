import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickRegisterSignInLink,
  clickRegisterSubmit,
  fillRegisterForm,
  hasAlreadyRegisteredError,
  isRegisterFormPage,
  registerFormValid,
} from "../dom";
import { ULTIPRO_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;

/** Account/Register form — fill profile + password, then submit Register. */
export class UltiproRegisterFormScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (!isRegisterFormPage()) return;
    // Existing-account error: do not refill/resubmit — next() clicks Sign In once.
    if (hasAlreadyRegisteredError()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillRegisterForm(config.profileDetail, ULTIPRO_PASSWORD);
  }

  async validate(): Promise<boolean> {
    if (!isRegisterFormPage()) return true;
    // Advance to next() so Sign In is clicked once (not in the make/validate loop).
    if (hasAlreadyRegisteredError()) return true;
    return registerFormValid();
  }

  async next(): Promise<void> {
    if (!isRegisterFormPage()) {
      console.log("[bot] ultipro registerForm next — handed off to Sign In");
      return;
    }

    if (hasAlreadyRegisteredError()) {
      console.log("[bot] ultipro registerForm — email already registered, opening Sign In");
      if (!clickRegisterSignInLink()) {
        throw new Error("UltiPro Sign In link not found after already-registered error");
      }
      return;
    }

    if (!clickRegisterSubmit()) {
      throw new Error("UltiPro Register button not found");
    }
  }
}

export const ultiproRegisterFormScene = new UltiproRegisterFormScene();
