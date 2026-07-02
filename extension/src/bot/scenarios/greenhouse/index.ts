import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { GREENHOUSE_SCENES } from "./scenes/constants";
import { greenhouseFormScene } from "./scenes/formScene";
import { greenhouseEmailVerificationScene } from "./scenes/emailVerificationScene";

/**
 * Greenhouse ATS scenario. All Greenhouse logic lives under this folder so new
 * scenarios can be added independently without touching this one.
 */
export class GreenhouseScenario extends BotScenario {
  readonly id = "greenhouse";

  matches(url: string): boolean {
    return /(^|\.)greenhouse\.io|boards\.greenhouse\.io|job-boards\.greenhouse\.io/i.test(
      url
    );
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case GREENHOUSE_SCENES.form:
        await runScene(greenhouseFormScene);
        break;
      case GREENHOUSE_SCENES.emailVerification:
        await runScene(greenhouseEmailVerificationScene);
        break;
    }
  }
}

export const greenhouseScenario = new GreenhouseScenario();
