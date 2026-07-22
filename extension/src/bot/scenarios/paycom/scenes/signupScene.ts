import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickSignInLink,
  clickSignupContinue,
  fillSignupForm,
  hasAlreadyRegisteredError,
  hasSignInDialog,
  hasSignupDialog,
  signupFormValid,
} from "../dom";
import { savePaycomJobUrl } from "../session";

const VALIDATE_DELAY_MS = 500;

/** "Getting You Started" create-account dialog after Apply. */
export class PaycomSignupScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    savePaycomJobUrl();

    // Already on Sign In — wait for validate/next to hand off.
    if (hasSignInDialog()) return;

    if (hasAlreadyRegisteredError()) {
      console.log("[bot] paycom signup — email already registered, opening Sign In");
      if (!clickSignInLink()) {
        throw new Error("Paycom Sign In link not found after already-registered error");
      }
      return;
    }

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillSignupForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    // Sign In dialog opened — exit signup so the runner can enter signIn.
    if (hasSignInDialog()) return true;
    if (!hasSignupDialog()) return false;
    // Stay in make/validate until Sign In is clicked — do not resubmit Continue.
    if (hasAlreadyRegisteredError()) return false;
    return signupFormValid();
  }

  async next(): Promise<void> {
    if (hasSignInDialog() || !hasSignupDialog()) {
      console.log("[bot] paycom signup next — handed off to Sign In");
      return;
    }

    if (hasAlreadyRegisteredError()) {
      if (!clickSignInLink()) {
        throw new Error("Paycom Sign In link not found after already-registered error");
      }
      return;
    }

    if (!clickSignupContinue()) {
      throw new Error("Paycom Continue To Application button not found");
    }
  }
}

export const paycomSignupScene = new PaycomSignupScene();
