import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { SMARTRECRUITERS_SCENES } from "./scenes/constants";
import { smartrecruitersDescriptionScene } from "./scenes/descriptionScene";
import { smartrecruitersFormScene } from "./scenes/formScene";
import { smartrecruitersPreliminaryQuestionsScene } from "./scenes/preliminaryQuestionsScene";

/**
 * SmartRecruiters ATS scenario (jobs.smartrecruiters.com/[org]/[jobId]).
 */
export class SmartrecruitersScenario extends BotScenario {
  readonly id = "smartrecruiters";

  /** Resume upload can take several seconds. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/jobs\.smartrecruiters\.com$/i.test(parsed.hostname)) return false;
      return /^\/[^/]+\/[^/?#]+/.test(parsed.pathname);
    } catch {
      return /jobs\.smartrecruiters\.com\/[^/]+\/[^/?#]+/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case SMARTRECRUITERS_SCENES.description:
        await runScene(smartrecruitersDescriptionScene);
        break;
      case SMARTRECRUITERS_SCENES.form:
        await runScene(smartrecruitersFormScene);
        break;
      case SMARTRECRUITERS_SCENES.preliminaryQuestions:
        await runScene(smartrecruitersPreliminaryQuestionsScene);
        break;
    }
  }
}

export const smartrecruitersScenario = new SmartrecruitersScenario();
