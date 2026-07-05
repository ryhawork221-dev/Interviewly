import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { APPLYTOJOB_SCENES } from "./scenes/constants";
import { applyToJobFormScene } from "./scenes/formScene";

/**
 * ApplyToJob / Resumator ATS scenario
 * ([org].applytojob.com/apply/[job id]/[job title] or /apply/confirm/[job id]).
 */
export class ApplyToJobScenario extends BotScenario {
  readonly id = "applytojob";

  matches(url: string): boolean {
    return /^https:\/\/[^/]+\.applytojob\.com\/apply\/(?:confirm\/[^/?#]+|[^/]+\/[^/?#]+)/i.test(
      url
    );
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case APPLYTOJOB_SCENES.form:
        await runScene(applyToJobFormScene);
        break;
    }
  }
}

export const applyToJobScenario = new ApplyToJobScenario();
