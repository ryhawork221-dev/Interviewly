import type { BotSceneHandler } from "../../base";
import { clickAutomationButton, hasSignInWithEmailButton } from "../dom";

const VALIDATE_DELAY_MS = 500;

/** Workday social sign-in chooser — click through to email sign-in. */
export class WorkdaySignInSocialScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    // Nothing to fill on the social provider chooser.
  }

  async validate(): Promise<boolean> {
    const valid = hasSignInWithEmailButton();
    console.log("[bot] workday signInSocial validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    console.log("[bot] workday signInSocial next — clicking Sign in with email");
    if (!(await clickAutomationButton("SignInWithEmailButton"))) {
      throw new Error("Sign in with email button not found");
    }
  }
}

export const workdaySignInSocialScene = new WorkdaySignInSocialScene();
