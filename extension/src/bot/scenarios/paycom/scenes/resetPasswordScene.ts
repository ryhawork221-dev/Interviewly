import { isStopped } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickAcceptCookies,
  clickResetPasswordSubmit,
  fillResetPasswordForm,
  isPasswordResetSuccess,
  isResetPasswordPage,
  resetPasswordFormValid,
} from "../dom";
import { loadPaycomJobUrl } from "../session";
import { PAYCOM_PASSWORD } from "./constants";

const VALIDATE_DELAY_MS = 500;
const SUCCESS_POLL_MS = 500;
const SUCCESS_TIMEOUT_MS = 15_000;

/** Password-reset landing page — set new password, submit, return to the job. */
export class PaycomResetPasswordScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 10;

  async make(): Promise<void> {
    if (isPasswordResetSuccess()) return;
    clickAcceptCookies();
    console.log("[bot] paycom resetPassword make — filling password fields");
    fillResetPasswordForm(PAYCOM_PASSWORD);
  }

  async validate(): Promise<boolean> {
    if (isPasswordResetSuccess()) return true;
    if (!isResetPasswordPage()) return false;
    return resetPasswordFormValid();
  }

  async next(): Promise<void> {
    if (!isPasswordResetSuccess()) {
      if (!clickResetPasswordSubmit()) {
        throw new Error("Paycom Reset password button not found");
      }

      const deadline = Date.now() + SUCCESS_TIMEOUT_MS;
      while (!isStopped() && Date.now() < deadline) {
        if (isPasswordResetSuccess()) break;
        if (document.querySelector('[data-testid="newPassword"]') == null) break;
        await sleep(SUCCESS_POLL_MS);
      }
    }

    const jobUrl = loadPaycomJobUrl();
    if (!jobUrl) {
      throw new Error("Original Paycom job URL missing after password reset");
    }

    console.log("[bot] paycom resetPassword — returning to original job", { jobUrl });
    window.location.assign(jobUrl);
  }
}

export const paycomResetPasswordScene = new PaycomResetPasswordScene();
