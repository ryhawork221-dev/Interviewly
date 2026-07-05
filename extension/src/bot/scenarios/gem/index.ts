import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { GEM_SCENES } from "./scenes/constants";
import { gemFormScene } from "./scenes/formScene";

/**
 * Gem ATS scenario (jobs.gem.com/[org]/[jobid]).
 */
export class GemScenario extends BotScenario {
  readonly id = "gem";

  matches(url: string): boolean {
    return /jobs\.gem\.com\/[^/]+\/[^/?#]+/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case GEM_SCENES.form:
        await runScene(gemFormScene);
        break;
    }
  }
}

export const gemScenario = new GemScenario();
