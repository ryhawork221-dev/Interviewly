import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { LEVER_SCENES } from "./scenes/constants";
import { leverFormScene } from "./scenes/formScene";

/**
 * Lever ATS scenario (jobs.lever.co/[org]/[jobId]/apply).
 * External company thank-you redirects (?LeverAppId=) are handled by the side panel.
 */
export class LeverScenario extends BotScenario {
  readonly id = "lever";

  /** Resume upload + parsing can take several seconds. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    return /jobs\.lever\.co\/[^/]+\/[^/?#]+/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case LEVER_SCENES.form:
        await runScene(leverFormScene);
        break;
    }
  }
}

export const leverScenario = new LeverScenario();
