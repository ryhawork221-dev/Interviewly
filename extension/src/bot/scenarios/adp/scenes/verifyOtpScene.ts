import { requestAdpVerificationCodeOnce } from "../../../contentRequests";
import { isStopped, loadPageConfig } from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import {
  clickVerifyOtp,
  fillOtpCode,
  otpValid,
  verifyOtpButtonEnabled,
} from "../dom";

const POLL_MS = 2000;
const TIMEOUT_MS = 120_000;
const VALIDATE_DELAY_MS = 500;

/** ADP email OTP verification dialog. */
export class AdpVerifyOtpScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 3;

  async make(): Promise<void> {
    if (otpValid()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const profileEmail = config.profileDetail.email?.trim();
    if (!profileEmail) throw new Error("Profile email missing — cannot verify ADP code");

    const deadline = Date.now() + TIMEOUT_MS;
    while (!isStopped() && Date.now() < deadline) {
      const code = await requestAdpVerificationCodeOnce(config.applicationId, profileEmail);
      if (code) {
        console.log("[bot] ADP verification code received");
        if (!fillOtpCode(code)) throw new Error("Failed to fill ADP OTP input");
        return;
      }
      await sleep(POLL_MS);
    }

    throw new Error(`ADP verification code not received within ${TIMEOUT_MS} seconds`);
  }

  async validate(): Promise<boolean> {
    return otpValid() && verifyOtpButtonEnabled();
  }

  async next(): Promise<void> {
    if (!clickVerifyOtp()) throw new Error("ADP Verify OTP button not found or disabled");
  }
}

export const adpVerifyOtpScene = new AdpVerifyOtpScene();
