import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { TRINETHIRE_SCENES } from "./scenes/constants";
import { trinetHireFormScene } from "./scenes/formScene";

/**
 * TrinetHire ATS scenario
 * (app.trinethire.com/companies/[company id]/jobs/[job id]).
 */
export class TrinetHireScenario extends BotScenario {
  readonly id = "trinethire";

  /** Resume upload can take a moment before the filename appears. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^app\.trinethire\.com$/i.test(parsed.hostname)) return false;
      return /^\/companies\/[^/]+\/jobs\/[^/]+(?:\/thank_you)?\/?$/i.test(parsed.pathname);
    } catch {
      return /app\.trinethire\.com\/companies\/[^/]+\/jobs\/[^/?#]+(?:\/thank_you)?/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case TRINETHIRE_SCENES.form:
        await runScene(trinetHireFormScene);
        break;
    }
  }
}

export const trinetHireScenario = new TrinetHireScenario();
