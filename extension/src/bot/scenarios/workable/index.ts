import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { WORKABLE_SCENES } from "./scenes/constants";
import { workableCaptchaScene } from "./scenes/captchaScene";
import { workableDescriptionScene } from "./scenes/descriptionScene";
import { workableFormScene } from "./scenes/formScene";

/**
 * Workable ATS scenario (apply.workable.com/[org]/j/[jobId]/apply).
 */
export class WorkableScenario extends BotScenario {
  readonly id = "workable";

  /** Resume upload to Workable S3 can take several seconds. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/apply\.workable\.com|jobs\.workable\.com$/i.test(parsed.hostname)) return false;
      // Job apply pages, org landing, and closed-job redirects (?not_found=true).
      return /^\/[^/]+(\/|$)/.test(parsed.pathname) || parsed.pathname === "/";
    } catch {
      return /(?:apply|jobs)\.workable\.com\/[^/?#]+/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case WORKABLE_SCENES.description:
        await runScene(workableDescriptionScene);
        break;
      case WORKABLE_SCENES.form:
        await runScene(workableFormScene);
        break;
      case WORKABLE_SCENES.captcha:
        await runScene(workableCaptchaScene);
        break;
    }
  }
}

export const workableScenario = new WorkableScenario();
