import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { BAMBOOHR_SCENES } from "./scenes/constants";
import { bamboohrDescriptionScene } from "./scenes/descriptionScene";
import { bamboohrFormScene } from "./scenes/formScene";

/**
 * BambooHR careers site scenario
 * (https://[org].bamboohr.com/careers/[job id]).
 */
export class BamboohrScenario extends BotScenario {
  readonly id = "bamboohr";

  matches(url: string): boolean {
    return /^https:\/\/[^/]+\.bamboohr\.com\/careers\/[^/?#]+/i.test(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case BAMBOOHR_SCENES.description:
        await runScene(bamboohrDescriptionScene);
        break;
      case BAMBOOHR_SCENES.form:
        await runScene(bamboohrFormScene);
        break;
    }
  }
}

export const bamboohrScenario = new BamboohrScenario();
