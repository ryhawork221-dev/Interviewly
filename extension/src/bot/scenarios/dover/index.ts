import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { DOVER_SCENES } from "./scenes/constants";
import { doverCaptchaScene } from "./scenes/captchaScene";
import { doverFormScene } from "./scenes/formScene";

/**
 * Dover ATS scenario (app.dover.com/apply/[org]/[jobId]).
 */
export class DoverScenario extends BotScenario {
  readonly id = "dover";

  /** Resume upload can take a moment before the chip replaces the file input. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^app\.dover\.com$/i.test(parsed.hostname)) return false;
      return /^\/apply\/[^/]+\/[^/?#]+/i.test(parsed.pathname);
    } catch {
      return /app\.dover\.com\/apply\/[^/]+\/[^/?#]+/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case DOVER_SCENES.captcha:
        await runScene(doverCaptchaScene);
        break;
      case DOVER_SCENES.form:
        await runScene(doverFormScene);
        break;
    }
  }
}

export const doverScenario = new DoverScenario();
