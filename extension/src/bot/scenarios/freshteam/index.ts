import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { FRESHTEAM_SCENES } from "./scenes/constants";
import { freshteamFailedScene } from "./scenes/failedScene";
import { freshteamFormScene } from "./scenes/formScene";

/**
 * Freshteam ATS scenario
 * (https://[org].freshteam.com/jobs/[job id]/[job title]#applicant-form).
 */
export class FreshteamScenario extends BotScenario {
  readonly id = "freshteam";
  readonly sceneTransitionMaxMs = 15000;

  matches(url: string): boolean {
    return /^https:\/\/[^/]+\.freshteam\.com\/jobs\/[^/]+\/[^/?#]+/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case FRESHTEAM_SCENES.form:
        await runScene(freshteamFormScene);
        break;
      case FRESHTEAM_SCENES.failed:
        await runScene(freshteamFailedScene);
        break;
    }
  }
}

export const freshteamScenario = new FreshteamScenario();
