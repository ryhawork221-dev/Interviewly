import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { CAREERSPAGE_SCENES } from "./scenes/constants";
import { careersPageDescriptionScene } from "./scenes/descriptionScene";
import { careersPageFormScene } from "./scenes/formScene";

/**
 * careers-page.com (Manatal) scenario
 * (https://www.careers-page.com/[org]/job/[job id]/apply).
 */
export class CareersPageScenario extends BotScenario {
  readonly id = "careerspage";
  readonly sceneTransitionMaxMs = 15000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^(?:www\.)?careers-page\.com$/i.test(parsed.hostname)) return false;
      return /^\/[^/]+\/job\/[^/]+(?:\/apply)?\/?$/i.test(parsed.pathname);
    } catch {
      return /careers-page\.com\/[^/]+\/job\/[^/?#]+(?:\/apply)?/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case CAREERSPAGE_SCENES.description:
        await runScene(careersPageDescriptionScene);
        break;
      case CAREERSPAGE_SCENES.form:
        await runScene(careersPageFormScene);
        break;
    }
  }
}

export const careersPageScenario = new CareersPageScenario();
