import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { ASHBY_SCENES } from "./scenes/constants";
import { ashbyFailedScene } from "./scenes/failedScene";
import { ashbyFormScene } from "./scenes/formScene";
import { ashbyOverviewScene } from "./scenes/overviewScene";

/**
 * Ashby ATS scenario (jobs.ashbyhq.com/[org]/[jobId]/application).
 */
export class AshbyScenario extends BotScenario {
  readonly id = "ashby";

  matches(url: string): boolean {
    return /jobs\.ashbyhq\.com\/[^/]+\/[^/?#]+/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case ASHBY_SCENES.overview:
        await runScene(ashbyOverviewScene);
        break;
      case ASHBY_SCENES.form:
        await runScene(ashbyFormScene);
        break;
      case ASHBY_SCENES.failed:
        await runScene(ashbyFailedScene);
        break;
    }
  }
}

export const ashbyScenario = new AshbyScenario();
