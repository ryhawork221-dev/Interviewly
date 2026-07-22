import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { RECRUITERFLOW_SCENES } from "./scenes/constants";
import { recruiterflowFormScene } from "./scenes/formScene";

/**
 * Recruiterflow ATS scenario
 * (`https://recruiterflow.com/[org]/jobs/[job id]`).
 */
export class RecruiterflowScenario extends BotScenario {
  readonly id = "recruiterflow";

  /** Resume parse/upload can take a moment before the file list appears. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^(?:www\.)?recruiterflow\.com$/i.test(parsed.hostname)) return false;
      return /^\/[^/]+\/jobs\/[^/]+\/?$/i.test(parsed.pathname);
    } catch {
      return /recruiterflow\.com\/[^/]+\/jobs\/[^/?#]+/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case RECRUITERFLOW_SCENES.form:
        await runScene(recruiterflowFormScene);
        break;
    }
  }
}

export const recruiterflowScenario = new RecruiterflowScenario();
