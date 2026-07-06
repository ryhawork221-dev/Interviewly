import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { RIPPLING_SCENES } from "./scenes/constants";
import { ripplingCaptchaScene } from "./scenes/captchaScene";
import { ripplingFormScene } from "./scenes/formScene";

/**
 * Rippling ATS scenario (ats.rippling.com/[org]/jobs/[jobId]/apply).
 */
export class RipplingScenario extends BotScenario {
  readonly id = "rippling";

  /** Resume upload + parsing can take several seconds. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    return /ats\.rippling\.com\/[^/]+\/jobs(\/|\?|$)/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case RIPPLING_SCENES.captcha:
        await runScene(ripplingCaptchaScene);
        break;
      case RIPPLING_SCENES.form:
        await runScene(ripplingFormScene);
        break;
    }
  }
}

export const ripplingScenario = new RipplingScenario();
