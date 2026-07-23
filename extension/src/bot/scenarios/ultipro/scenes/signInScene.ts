import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickAuth0SignUpLink,
  clickSignInSubmit,
  fillSignInForm,
  isSignInPage,
  shouldAuth0RedirectToSignUp,
  signInFormValid,
} from "../dom";
import { ULTIPRO_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;

/**
 * UKG passphrase sign-in, or Auth0 ULP login (`signin-us`).
 * Redirect to Sign up only while signup-done flag is false; afterward, sign in.
 */
export class UltiproSignInScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    // Flag false → go Sign up once. Flag true → fill Sign in.
    if (shouldAuth0RedirectToSignUp()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillSignInForm(config.profileDetail, ULTIPRO_PASSWORD);
  }

  async validate(): Promise<boolean> {
    if (shouldAuth0RedirectToSignUp()) return true;
    if (!isSignInPage()) return true;
    return signInFormValid();
  }

  async next(): Promise<void> {
    if (shouldAuth0RedirectToSignUp()) {
      console.log("[bot] Ultipro signIn — opening Sign up (signup flag false)");
      if (!clickAuth0SignUpLink()) {
        throw new Error("UltiPro Auth0 Sign up link not found");
      }
      return;
    }

    console.log("[bot] Ultipro signIn — Sign in (signup flag true)");
    if (!clickSignInSubmit()) {
      throw new Error("UltiPro Sign in button not found");
    }
  }
}

export const ultiproSignInScene = new UltiproSignInScene();
