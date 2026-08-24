import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { WORKDAY_SCENES } from "./scenes/constants";
import { matchesWorkdayUrl } from "./workdayUrls";
import { workdayForgotPasswordScene } from "./scenes/forgotPasswordScene";
import { workdayResetPasswordScene } from "./scenes/resetPasswordScene";
import { workdayCreateAccountScene } from "./scenes/createAccountScene";
import { workdaySignInScene } from "./scenes/signInScene";
import { workdaySignInSocialScene } from "./scenes/signInSocialScene";
import { workdayReviewScene } from "./scenes/reviewScene";
import { workdaySelfIdentifyScene } from "./scenes/selfIdentifyScene";
import { workdayTakeAssessmentScene } from "./scenes/takeAssessmentScene";
import { workdayVoluntaryDisclosuresScene } from "./scenes/voluntaryDisclosuresScene";
import { workdayApplicationQuestionsScene } from "./scenes/applicationQuestionsScene";
import { workdayMyExperienceScene } from "./scenes/myExperienceScene";
import { workdayMyInformationScene } from "./scenes/myInformationScene";
import { workdayUploadResumeScene } from "./scenes/uploadResumeScene";

/**
 * Workday Careers (myworkdayjobs.com) scenario.
 */
export class WorkdayScenario extends BotScenario {
  readonly id = "workday";
  readonly sceneWaitMs = 2_000;
  readonly sceneTransitionMaxMs = 10_000;

  matches(url: string): boolean {
    const ok = matchesWorkdayUrl(url);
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
      case WORKDAY_SCENES.forgotPassword:
        console.log("[bot] workday running forgotPassword scene");
        await runScene(workdayForgotPasswordScene);
        break;
      case WORKDAY_SCENES.resetPassword:
        console.log("[bot] workday running resetPassword scene");
        await runScene(workdayResetPasswordScene);
        break;
      case WORKDAY_SCENES.uploadResume:
        console.log("[bot] workday running uploadResume scene");
        await runScene(workdayUploadResumeScene);
        break;
      case WORKDAY_SCENES.myInformation:
        console.log("[bot] workday running myInformation scene");
        await runScene(workdayMyInformationScene);
        break;
      case WORKDAY_SCENES.myExperience:
        console.log("[bot] workday running myExperience scene");
        await runScene(workdayMyExperienceScene);
        break;
      case WORKDAY_SCENES.applicationQuestions:
        console.log("[bot] workday running applicationQuestions scene");
        await runScene(workdayApplicationQuestionsScene);
        break;
      case WORKDAY_SCENES.voluntaryDisclosures:
        console.log("[bot] workday running voluntaryDisclosures scene");
        await runScene(workdayVoluntaryDisclosuresScene);
        break;
      case WORKDAY_SCENES.selfIdentify:
        console.log("[bot] workday running selfIdentify scene");
        await runScene(workdaySelfIdentifyScene);
        break;
      case WORKDAY_SCENES.takeAssessment:
        console.log("[bot] workday running takeAssessment scene");
        await runScene(workdayTakeAssessmentScene);
        break;
      case WORKDAY_SCENES.review:
        console.log("[bot] workday running review scene");
        await runScene(workdayReviewScene);
        break;
      default:
        console.log("[bot] workday handleScene — no handler for scene", scene);
    }
  }
}

export const workdayScenario = new WorkdayScenario();
