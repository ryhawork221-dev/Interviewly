import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { JOBDIVA_SCENES } from "./scenes/constants";
import { jobdivaChooseApplyModeScene } from "./scenes/chooseApplyModeScene";
import { jobdivaJobDescriptionScene } from "./scenes/jobDescriptionScene";
import { jobdivaQuickApplyScene } from "./scenes/quickApplyScene";

/**
 * JobDiva portal (jobdiva.com/portal/…) scenario.
 */
export class JobdivaScenario extends BotScenario {
  readonly id = "jobdiva";

  matches(url: string): boolean {
    return /jobdiva\.com\/portal/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case JOBDIVA_SCENES.jobDescription:
        await runScene(jobdivaJobDescriptionScene);
        break;
      case JOBDIVA_SCENES.chooseApplyMode:
        await runScene(jobdivaChooseApplyModeScene);
        break;
      case JOBDIVA_SCENES.quickApply:
        await runScene(jobdivaQuickApplyScene);
        break;
    }
  }
}

export const jobdivaScenario = new JobdivaScenario();
