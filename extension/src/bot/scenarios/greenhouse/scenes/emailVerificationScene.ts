import { requestGreenhouseCodeOnce } from "../../../contentRequests";
import {
  isStopped,
  loadPageConfig,
} from "../../../pageSession";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import { clickSubmit, fillSecurityCode, securityCodeValid } from "../dom";

const POLL_MS = 2000;
const TIMEOUT_MS = 120_000;
const VALIDATE_DELAY_MS = 500;

/** Greenhouse post-submit email verification — poll Gmail for 8-char code, fill, resubmit. */
export class GreenhouseEmailVerificationScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;
  maxRetries = 3;

  async make(): Promise<void> {
    if (securityCodeValid()) return;

    const config = loadPageConfig();
    if (!config) throw new Error("Bot config missing");

    const profileEmail = config.profileDetail.email?.trim();
    if (!profileEmail) throw new Error("Profile email missing — cannot verify Greenhouse code");

    const deadline = Date.now() + TIMEOUT_MS;
    while (!isStopped() && Date.now() < deadline) {
      const code = await requestGreenhouseCodeOnce(config.applicationId, profileEmail);
      if (code) {
        console.log("[bot] Greenhouse security code received");
        if (!fillSecurityCode(code)) {
          throw new Error("Failed to fill security code inputs");
        }
        return;
      }
      await sleep(POLL_MS);
    }

    throw new Error(`Email verification code not received within ${TIMEOUT_MS} seconds`);
  }

  async validate(): Promise<boolean> {
    return securityCodeValid();
  }

  async next(): Promise<void> {
    clickSubmit();
  }
}

export const greenhouseEmailVerificationScene = new GreenhouseEmailVerificationScene();
