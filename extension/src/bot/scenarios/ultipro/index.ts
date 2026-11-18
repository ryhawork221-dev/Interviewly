import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { isUltiproJobUrl } from "./dom";
import { detectScene } from "./scenes";
import { ULTIPRO_SCENES } from "./scenes/constants";
import { ultiproApplyFormScene } from "./scenes/applyFormScene";
import { ultiproQuickApplyConsentScene } from "./scenes/quickApplyConsentScene";
import { ultiproDescriptionScene } from "./scenes/descriptionScene";
import { ultiproRegisterFormScene } from "./scenes/registerFormScene";
import { ultiproRegisterScene } from "./scenes/registerScene";
import { ultiproRegistrationDetailsScene } from "./scenes/registrationDetailsScene";
import { ultiproSignInScene } from "./scenes/signInScene";
import { ultiproSignUpScene } from "./scenes/signUpScene";

/**
 * UltiPro / UKG recruiting ATS scenario
 * (`recruiting[2].ultipro.com/.../JobBoard/...`, AuthCode/Register, and `signin[-us].ultipro.com`).
 */
export class UltiproScenario extends BotScenario {
  readonly id = "ultipro";

  matches(url: string): boolean {
    return isUltiproJobUrl(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case ULTIPRO_SCENES.description:
        await runScene(ultiproDescriptionScene);
        break;
      case ULTIPRO_SCENES.register:
        await runScene(ultiproRegisterScene);
        break;
      case ULTIPRO_SCENES.registerForm:
        await runScene(ultiproRegisterFormScene);
        break;
      case ULTIPRO_SCENES.registrationDetails:
        await runScene(ultiproRegistrationDetailsScene);
        break;
      case ULTIPRO_SCENES.signIn:
        await runScene(ultiproSignInScene);
        break;
      case ULTIPRO_SCENES.signUp:
        await runScene(ultiproSignUpScene);
        break;
      case ULTIPRO_SCENES.quickApplyConsent:
        await runScene(ultiproQuickApplyConsentScene);
        break;
      case ULTIPRO_SCENES.applyForm:
        await runScene(ultiproApplyFormScene);
        break;
    }
  }
}

export const ultiproScenario = new UltiproScenario();
