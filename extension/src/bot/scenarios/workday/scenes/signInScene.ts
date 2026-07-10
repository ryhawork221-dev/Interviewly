import {
  requestOpenTabUntilLoadedAndClose,
  requestWorkdayVerificationLinkOnce,
} from "../../../contentRequests";
import { isStopped, loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickAutomationButton,
  clickVisibleAuthFilter,
  fillAutomationInput,
  hasCreateAccountForm,
  hasSignInCredentialsError,
  hasSignInForm,
  hasSignInVerificationRequired,
  signInFormValid,
} from "../dom";
import { isWorkdayAccountCreated } from "../session";
import { WORKDAY_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;
const SIGN_IN_SETTLE_MS = 1500;
const VERIFICATION_POLL_MS = 3000;
const VERIFICATION_TIMEOUT_MS = 120_000;
const ACTIVATE_SETTLE_MS = 3000;

/** Workday sign-in form — fill email/password, submit. */
export class WorkdaySignInScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (!isWorkdayAccountCreated()) {
      console.log("[bot] workday signIn make — account not created, switching to create account");
      if (hasCreateAccountForm()) return;
      await clickAutomationButton("createAccountLink");
      await sleep(500);
      return;
    }

    console.log("[bot] workday signIn make — filling form");
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const email = config.profileDetail.email?.trim();
    if (!email) throw new Error("Profile email missing — cannot sign in to Workday");

    fillAutomationInput("email", email);
    fillAutomationInput("password", WORKDAY_PASSWORD);
  }

  async validate(): Promise<boolean> {
    if (!isWorkdayAccountCreated()) {
      const valid = hasCreateAccountForm() || !hasSignInForm();
      console.log("[bot] workday signIn validate (redirect create account)", {
        valid,
        createForm: hasCreateAccountForm(),
        signInForm: hasSignInForm(),
      });
      return valid;
    }

    const valid = signInFormValid();
    console.log("[bot] workday signIn validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    if (!isWorkdayAccountCreated()) {
      console.log("[bot] workday signIn next — skipped (redirected to create account)");
      return;
    }

    await this.clickSignIn();

    if (hasSignInVerificationRequired()) {
      await this.verifyAccountFromEmail();
      await sleep(SIGN_IN_SETTLE_MS);
      await this.clickSignIn();
      return;
    }

    if (hasSignInCredentialsError()) {
      console.log("[bot] workday signIn — credentials error, opening forgot password");
      if (!(await clickAutomationButton("forgotPasswordLink"))) {
        throw new Error("Forgot your password link not found");
      }
      await sleep(SIGN_IN_SETTLE_MS);
    }
  }

  private async clickSignIn(): Promise<void> {
    console.log("[bot] workday signIn next — clicking Sign In");
    if (!clickVisibleAuthFilter("Sign In")) {
      if (!clickVisibleAuthFilter("Submit")) {
        throw new Error("Sign In button not found");
      }
    }
    await sleep(SIGN_IN_SETTLE_MS);
  }

  private async verifyAccountFromEmail(): Promise<void> {
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const profileEmail = config.profileDetail.email?.trim();
    if (!profileEmail) throw new Error("Profile email missing — cannot verify Workday account");

    console.log("[bot] workday signIn — verification required, polling Gmail", { profileEmail });
    const deadline = Date.now() + VERIFICATION_TIMEOUT_MS;
    let link: string | null = null;

    while (!isStopped() && Date.now() < deadline) {
      link = await requestWorkdayVerificationLinkOnce(config.applicationId, profileEmail);
      if (link) break;
      await sleep(VERIFICATION_POLL_MS);
    }

    if (!link) {
      throw new Error(
        `Workday verification email not received within ${VERIFICATION_TIMEOUT_MS / 1000} seconds`
      );
    }

    console.log("[bot] workday signIn — opening verification link in background tab", { link });
    await requestOpenTabUntilLoadedAndClose(link, ACTIVATE_SETTLE_MS);
    console.log("[bot] workday signIn — verification tab closed");
  }
}

export const workdaySignInScene = new WorkdaySignInScene();
