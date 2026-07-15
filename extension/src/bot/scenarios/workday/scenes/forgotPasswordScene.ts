import { requestWorkdayPasswordResetLinkOnce } from "../../../contentRequests";
import { WithheldError } from "../../../errors";
import { isStopped, loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickResetPasswordButton,
  fillAutomationInput,
  forgotPasswordFormValid,
  hasForgotPasswordAlertMessage,
} from "../dom";

const VALIDATE_DELAY_MS = 500;
const SETTLE_MS = 1500;
const RESET_LINK_POLL_MS = 3000;
const RESET_LINK_TIMEOUT_MS = 60_000;

/** Workday forgot-password — request reset email, poll Gmail, redirect same tab. */
export class WorkdayForgotPasswordScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 8;

  async make(): Promise<void> {
    if (hasForgotPasswordAlertMessage()) return;

    console.log("[bot] workday forgotPassword make — filling email");
    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const email = config.profileDetail.email?.trim();
    if (!email) throw new Error("Profile email missing — cannot reset Workday password");

    fillAutomationInput("email", email);
  }

  async validate(): Promise<boolean> {
    const valid = forgotPasswordFormValid();
    console.log("[bot] workday forgotPassword validate", { valid });
    return valid;
  }

  async next(): Promise<void> {
    if (!hasForgotPasswordAlertMessage()) {
      console.log("[bot] workday forgotPassword next — clicking Reset Password");
      if (!clickResetPasswordButton()) {
        throw new Error("Reset Password button not found");
      }
      await sleep(SETTLE_MS);
    }

    if (!hasForgotPasswordAlertMessage()) {
      throw new Error("Workday did not confirm password reset email was sent");
    }

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const profileEmail = config.profileDetail.email?.trim();
    if (!profileEmail) throw new Error("Profile email missing — cannot fetch password reset link");

    console.log("[bot] workday forgotPassword — polling Gmail for reset link", { profileEmail });
    const deadline = Date.now() + RESET_LINK_TIMEOUT_MS;
    let link: string | null = null;

    while (!isStopped() && Date.now() < deadline) {
      link = await requestWorkdayPasswordResetLinkOnce(config.applicationId, profileEmail);
      if (link) break;
      await sleep(RESET_LINK_POLL_MS);
    }

    if (!link) {
      throw new WithheldError(
        `Workday password reset email not received within ${RESET_LINK_TIMEOUT_MS / 1000} seconds`
      );
    }

    console.log("[bot] workday forgotPassword — redirecting to reset link", { link });
    window.location.assign(link);
  }
}

export const workdayForgotPasswordScene = new WorkdayForgotPasswordScene();
