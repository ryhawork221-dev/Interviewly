import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { WORKDAY_SCENES } from "./scenes/constants";
import { workdayCreateAccountScene } from "./scenes/createAccountScene";
import { workdaySignInScene } from "./scenes/signInScene";
import { workdaySignInSocialScene } from "./scenes/signInSocialScene";
import { workdayMyInformationScene } from "./scenes/myInformationScene";
import { workdayUploadResumeScene } from "./scenes/uploadResumeScene";

/**
 * Workday Careers (myworkdayjobs.com) scenario.
 */
export class WorkdayScenario extends BotScenario {
  readonly id = "workday";

  matches(url: string): boolean {
    const ok = /\.wd\d+\.myworkdayjobs\.com/i.test(url);
    if (ok) console.log("[bot] workday matches", url);
    return ok;
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    console.log("[bot] workday handleScene", { scene, url: location.href });
    switch (scene) {
      case WORKDAY_SCENES.createAccount:
        console.log("[bot] workday running createAccount scene");
        await runScene(workdayCreateAccountScene);
        break;
      case WORKDAY_SCENES.signInSocial:
        console.log("[bot] workday running signInSocial scene");
        await runScene(workdaySignInSocialScene);
        break;
      case WORKDAY_SCENES.signIn:
        console.log("[bot] workday running signIn scene");
        await runScene(workdaySignInScene);
        break;
      case WORKDAY_SCENES.uploadResume:
        console.log("[bot] workday running uploadResume scene");
        await runScene(workdayUploadResumeScene);
        break;
      case WORKDAY_SCENES.myInformation:
        console.log("[bot] workday running myInformation scene");
        await runScene(workdayMyInformationScene);
        break;
      default:
        console.log("[bot] workday handleScene — no handler for scene", scene);
    }
  }
}

export const workdayScenario = new WorkdayScenario();
