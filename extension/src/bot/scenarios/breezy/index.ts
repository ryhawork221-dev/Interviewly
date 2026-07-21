import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { BREEZY_SCENES } from "./scenes/constants";
import { breezyDescriptionScene } from "./scenes/descriptionScene";
import { breezyFormScene } from "./scenes/formScene";

/**
 * Breezy ATS scenario
 * (https://[org].breezy.hr/p/[job id]/apply).
 */
export class BreezyScenario extends BotScenario {
  readonly id = "breezy";

  /** Resume upload can take a moment before Attached replaces Upload Resume. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^[^.]+\.breezy\.hr$/i.test(parsed.hostname)) return false;
      return /^\/p\/[^/]+(?:\/apply(?:\/submitted)?)?\/?$/i.test(parsed.pathname);
    } catch {
      return /[^/]+\.breezy\.hr\/p\/[^/?#]+(?:\/apply(?:\/submitted)?)?/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case BREEZY_SCENES.description:
        await runScene(breezyDescriptionScene);
        break;
      case BREEZY_SCENES.form:
        await runScene(breezyFormScene);
        break;
    }
  }
}

export const breezyScenario = new BreezyScenario();
