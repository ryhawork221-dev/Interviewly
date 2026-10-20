import { requestRealMouseClick } from "../../../contentRequests";
import { sleep } from "../../../util";
import type { BotSceneHandler } from "../../base";
import { clickSubmit, hasTurnstileCaptcha, isTurnstileSolved, turnstileClickPoint } from "../dom";

const CLICK_DELAY_MS = 1000;

/** Cloudflare Turnstile — trusted CDP click inside the widget viewport. */
export class DoverCaptchaScene implements BotSceneHandler {
  maxRetries = 15;

  async make(): Promise<void> {
    // No DOM preparation; validate/next handle the widget.
  }

  async validate(): Promise<boolean> {
    if (isTurnstileSolved()) return true;
    if (!hasTurnstileCaptcha()) {
      console.log("[bot] captcha not ready — turnstile container missing or empty");
      return false;
    }
    return true;
  }

  async next(): Promise<void> {
    if (isTurnstileSolved()) {
      console.log("[bot] turnstile solved — submitting application");
      if (!clickSubmit()) throw new Error("Dover Apply button not found or disabled");
      return;
    }

    await sleep(CLICK_DELAY_MS);

    const point = turnstileClickPoint();
    if (!point) throw new Error("Turnstile click point not found");

    console.log("[bot] turnstile trusted click", point);
    await requestRealMouseClick(point.x, point.y);

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && !isTurnstileSolved()) {
      await sleep(200);
    }

    if (!isTurnstileSolved()) return;

    console.log("[bot] turnstile solved — submitting application");
    if (!clickSubmit()) throw new Error("Dover Apply button not found or disabled");
  }
}

export const doverCaptchaScene = new DoverCaptchaScene();
