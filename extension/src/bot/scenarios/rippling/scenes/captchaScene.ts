import { requestRealMouseClick } from "../../../contentRequests";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import { hasTurnstileCaptcha, turnstileClickPoint } from "../dom";

const CLICK_DELAY_MS = 1000;

/** Cloudflare Turnstile — trusted CDP click inside the widget viewport. */
export class RipplingCaptchaScene implements BotSceneHandler {
  maxRetries = 15;

  async make(): Promise<void> {
    // No DOM preparation; validate/next handle the widget.
  }

  async validate(): Promise<boolean> {
    if (!hasTurnstileCaptcha()) {
      console.log("[bot] captcha not ready — turnstile container missing or empty");
      return false;
    }
    return true;
  }

  async next(): Promise<void> {
    await sleep(CLICK_DELAY_MS);

    const point = turnstileClickPoint();
    if (!point) throw new Error("Turnstile click point not found");

    console.log("[bot] turnstile trusted click", point);
    await requestRealMouseClick(point.x, point.y);
  }
}

export const ripplingCaptchaScene = new RipplingCaptchaScene();
