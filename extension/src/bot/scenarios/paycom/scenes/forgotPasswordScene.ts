import { loadPageConfig } from "../../../pageSession";
import type { BotSceneHandler } from "../../base";
import {
  clickForgotPasswordSend,
  fillForgotPasswordForm,
  forgotPasswordFormValid,
  hasEmailSentDialog,
  hasForgotPasswordDialog,
} from "../dom";

const VALIDATE_DELAY_MS = 500;

/** Forgot Password dialog — enter email and send reset link. */
export class PaycomForgotPasswordScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (hasEmailSentDialog()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const email = config.profileDetail.email?.trim();
    if (!email) throw new Error("Profile email missing — cannot reset Paycom password");

    console.log("[bot] paycom forgotPassword make — filling email");
    fillForgotPasswordForm(config.profileDetail);
  }

  async validate(): Promise<boolean> {
    // Email Sent dialog opened — exit so the runner can poll Gmail there.
    if (hasEmailSentDialog()) return true;
    if (!hasForgotPasswordDialog()) return false;
    return forgotPasswordFormValid();
  }

  async next(): Promise<void> {
    if (hasEmailSentDialog() || !hasForgotPasswordDialog()) {
      console.log("[bot] paycom forgotPassword next — handed off to Email Sent");
      return;
    }

    if (!clickForgotPasswordSend()) {
      throw new Error("Paycom Send Email button not found");
    }
  }
}

export const paycomForgotPasswordScene = new PaycomForgotPasswordScene();
