import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { RECRUITEE_SCENES } from "./scenes/constants";
import { recruiteeDescriptionScene } from "./scenes/descriptionScene";
import { recruiteeFormScene } from "./scenes/formScene";

/**
 * Recruitee ATS scenario
 * (`*.recruitee.com/o/[job id]` or custom career domains with the same `/o/…` path).
 */
export class RecruiteeScenario extends BotScenario {
  readonly id = "recruitee";

  /** Resume upload can take a moment before the filename chip appears. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      // Hosted or custom-domain career sites share /o/[slug] (/c/new for apply).
      return /^\/o\/[^/]+(?:\/c\/new)?\/?$/i.test(parsed.pathname);
    } catch {
      return /\/o\/[^/?#]+(?:\/c\/new)?/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case RECRUITEE_SCENES.description:
        await runScene(recruiteeDescriptionScene);
        break;
      case RECRUITEE_SCENES.form:
        await runScene(recruiteeFormScene);
        break;
    }
  }
}

export const recruiteeScenario = new RecruiteeScenario();
