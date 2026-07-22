import type { BotSceneHandler } from "../../base";
import { isRecaptchaChallengeVisible } from "../dom";

/**
 * Interactive reCAPTCHA challenge overlay.
 * No make / no next — wait until the challenge wrapper is no longer visible.
 */
export class DayforceRecaptchaScene implements BotSceneHandler {
  validateDelayMs = 2000;
  /** Allow several minutes for manual solve. */
  maxRetries = 60;

  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    const visible = isRecaptchaChallengeVisible();
    if (visible) {
      console.log("[bot] waiting for reCAPTCHA challenge to be dismissed");
      return false;
    }
    return true;
  }

  async next(): Promise<void> {
    // No trigger — user already solved / dismissed the challenge.
  }
}

export const dayforceRecaptchaScene = new DayforceRecaptchaScene();
