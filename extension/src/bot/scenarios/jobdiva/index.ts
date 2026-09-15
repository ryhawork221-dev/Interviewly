import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { matchesJobdivaUrl } from "./jobdivaUrls";
import { JOBDIVA_SCENES } from "./scenes/constants";
import { jobdivaChooseApplyModeScene } from "./scenes/chooseApplyModeScene";
import { jobdivaJobDescriptionScene } from "./scenes/jobDescriptionScene";
import { jobdivaQuickApplyScene } from "./scenes/quickApplyScene";

/**
 * JobDiva candidate portal (`/portal/…` and `openjob_outside.jsp` apply links).
 */
export class JobdivaScenario extends BotScenario {
  readonly id = "jobdiva";
  /** Portal is a hash-routed SPA; wait for Apply Now / modals to mount. */
  readonly sceneWaitMs = 4000;
  /** Give Quick Apply time to show success before re-running the form scene. */
  readonly sceneTransitionMaxMs = 10_000;

  matches(url: string): boolean {
    return matchesJobdivaUrl(url);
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
