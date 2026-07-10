import { loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  checkAutomationCheckbox,
  clickAutomationButton,
  clickVisibleAuthFilter,
  createAccountFormValid,
  fillAutomationInput,
  hasCreateAccountCheckbox,
  hasCreateAccountForm,
  hasSignInForm,
} from "../dom";
import { isWorkdayAccountCreated, setWorkdayAccountCreated } from "../session";
import { WORKDAY_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;

/** Workday create-account form — fill, consent, submit (or switch to sign-in if already created). */
export class WorkdayCreateAccountScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 5;

  async make(): Promise<void> {
    if (isWorkdayAccountCreated()) {
      console.log("[bot] workday createAccount make — account already created, switching to sign-in");
      if (hasSignInForm()) return;
      await clickAutomationButton("signInLink");
      await sleep(500);
      return;
    }

    console.log("[bot] workday createAccount make — filling form");
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const email = config.profileDetail.email?.trim();
    if (!email) throw new Error("Profile email missing — cannot create Workday account");

    fillAutomationInput("email", email);
    fillAutomationInput("password", WORKDAY_PASSWORD);
    fillAutomationInput("verifyPassword", WORKDAY_PASSWORD);
    if (hasCreateAccountCheckbox()) {
      checkAutomationCheckbox("createAccountCheckbox");
    }
  }

  async validate(): Promise<boolean> {
    if (isWorkdayAccountCreated()) {
      const valid = hasSignInForm() || !hasCreateAccountForm();
      console.log("[bot] workday createAccount validate (post-create)", {
        valid,
        signInForm: hasSignInForm(),
        createForm: hasCreateAccountForm(),
      });
      return valid;
    }
    const valid = createAccountFormValid();
    console.log("[bot] workday createAccount validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    if (isWorkdayAccountCreated()) {
      console.log("[bot] workday createAccount next — skipped (already created)");
      return;
    }
    console.log("[bot] workday createAccount next — clicking Create Account");
    if (!clickVisibleAuthFilter("Create Account")) {
      console.error("[bot] workday createAccount next — Create Account button not found");
    }
    setWorkdayAccountCreated(true);
    console.log("[bot] workday createAccount next — accountCreated flag set");
  }
}

export const workdayCreateAccountScene = new WorkdayCreateAccountScene();
