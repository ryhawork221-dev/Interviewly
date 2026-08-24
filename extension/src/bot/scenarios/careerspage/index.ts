import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { CAREERSPAGE_SCENES } from "./scenes/constants";
import { careersPageDescriptionScene } from "./scenes/descriptionScene";
import { careersPageFormScene } from "./scenes/formScene";
import { matchesCareersPageUrl } from "./careerspageUrls";

/**
 * careers-page.com (Manatal) scenario
 * (`www.careers-page.com/[org]/job/[id]/apply` or `[org].careers-page.com/jobs/[id]/apply`).
 */
export class CareersPageScenario extends BotScenario {
  readonly id = "careerspage";
  readonly sceneTransitionMaxMs = 15000;

  matches(url: string): boolean {
    return matchesCareersPageUrl(url);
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
