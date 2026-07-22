import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickForgotPasswordLink,
  clickSignInSubmit,
  fillSignInForm,
  hasForgotPasswordDialog,
  hasSignInCredentialsError,
  hasSignInDialog,
  signInFormValid,
} from "../dom";
import { PAYCOM_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;

/** "Sign In" dialog — email + password. */
export class PaycomSignInScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (hasForgotPasswordDialog()) return;

    if (hasSignInCredentialsError()) {
      console.log("[bot] paycom signIn — credentials error, opening Forgot Password");
      if (!clickForgotPasswordLink()) {
        throw new Error("Paycom Forgot your password link not found");
      }
      return;
    }

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillSignInForm(config.profileDetail, PAYCOM_PASSWORD);
  }

  async validate(): Promise<boolean> {
    // Forgot Password dialog opened — exit signIn so the runner can enter that scene.
    if (hasForgotPasswordDialog()) return true;
    if (!hasSignInDialog()) return false;
    // Stay in make/validate until Forgot Password is clicked — do not resubmit.
    if (hasSignInCredentialsError()) return false;
    return signInFormValid();
  }

  async next(): Promise<void> {
    if (hasForgotPasswordDialog() || !hasSignInDialog()) {
      console.log("[bot] paycom signIn next — handed off to Forgot Password");
      return;
    }

    if (hasSignInCredentialsError()) {
      if (!clickForgotPasswordLink()) {
        throw new Error("Paycom Forgot your password link not found");
      }
      return;
    }

    if (!clickSignInSubmit()) {
      throw new Error("Paycom Sign In Continue button not found");
    }
  }
}

export const paycomSignInScene = new PaycomSignInScene();
