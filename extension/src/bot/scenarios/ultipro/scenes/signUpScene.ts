import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  auth0SignUpFormValid,
  clickAuth0LogInLink,
  clickAuth0SignUpSubmit,
  fillAuth0SignUpForm,
  hasAuth0UserAlreadyExistsError,
  isAuth0SignUpPage,
} from "../dom";
import { ULTIPRO_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 750;

/** Auth0 `/u/signup` — Email + Password, then Continue (or Log in if email exists). */
export class UltiproSignUpScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (!isAuth0SignUpPage()) return;
    // Existing account: do not refill/resubmit — next() clicks Log in once.
    if (hasAuth0UserAlreadyExistsError()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");
    fillAuth0SignUpForm(config.profileDetail, ULTIPRO_PASSWORD);
  }

  async validate(): Promise<boolean> {
    if (!isAuth0SignUpPage()) return true;
    // Advance to next() so Log in is clicked once (not in the make/validate loop).
    if (hasAuth0UserAlreadyExistsError()) return true;
    return auth0SignUpFormValid();
  }

  async next(): Promise<void> {
    if (!isAuth0SignUpPage()) return;

    if (hasAuth0UserAlreadyExistsError()) {
      console.log("[bot] Ultipro signUp — user already exists, opening Log in");
      if (!clickAuth0LogInLink()) {
        throw new Error("UltiPro Auth0 Log in link not found after user-already-exists error");
      }
      return;
    }

    console.log("[bot] Ultipro signUp — Continue");
    if (!clickAuth0SignUpSubmit()) {
      throw new Error("UltiPro Auth0 Continue button not found");
    }
  }
}

export const ultiproSignUpScene = new UltiproSignUpScene();
