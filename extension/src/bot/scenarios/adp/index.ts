import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { ADP_SCENES } from "./scenes/constants";
import { adpApplyPersonalInfoScene } from "./scenes/applyPersonalInfoScene";
import { adpApplyQuestionsScene } from "./scenes/applyQuestionsScene";
import { adpApplyResumeScene } from "./scenes/applyResumeScene";
import { adpApplyReviewScene } from "./scenes/applyReviewScene";
import { adpApplySelfAttestScene } from "./scenes/applySelfAttestScene";
import { adpApplyVsidScene } from "./scenes/applyVsidScene";
import { adpChoose2faScene } from "./scenes/choose2faScene";
import { adpContinueApplicantScene } from "./scenes/continueApplicantScene";
import { adpJobDescriptionScene } from "./scenes/jobDescriptionScene";
import { adpLoginFormScene } from "./scenes/loginFormScene";
import { adpPrivacyPolicyScene } from "./scenes/privacyPolicyScene";
import { adpVerifyOtpScene } from "./scenes/verifyOtpScene";
import { matchesAdpRecruitmentUrl } from "./dom";

/** ADP Workforce Now recruitment apply flow. */
export class AdpScenario extends BotScenario {
  readonly id = "adp";
  readonly sceneWaitMs = 3000;
  readonly sceneTransitionMaxMs = 15000;

  matches(url: string): boolean {
    return matchesAdpRecruitmentUrl(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case ADP_SCENES.privacyPolicy:
        await runScene(adpPrivacyPolicyScene);
        break;
      case ADP_SCENES.jobDescription:
        await runScene(adpJobDescriptionScene);
        break;
      case ADP_SCENES.continueApplicant:
        await runScene(adpContinueApplicantScene);
        break;
      case ADP_SCENES.loginForm:
        await runScene(adpLoginFormScene);
        break;
      case ADP_SCENES.choose2fa:
        await runScene(adpChoose2faScene);
        break;
      case ADP_SCENES.verifyOtp:
        await runScene(adpVerifyOtpScene);
        break;
      case ADP_SCENES.applyPersonalInfo:
        await runScene(adpApplyPersonalInfoScene);
        break;
      case ADP_SCENES.applyResume:
        await runScene(adpApplyResumeScene);
        break;
      case ADP_SCENES.applyQuestions:
        await runScene(adpApplyQuestionsScene);
        break;
      case ADP_SCENES.applyVsid:
        await runScene(adpApplyVsidScene);
        break;
      case ADP_SCENES.applyReview:
        await runScene(adpApplyReviewScene);
        break;
      case ADP_SCENES.applySelfAttest:
        await runScene(adpApplySelfAttestScene);
        break;
    }
  }
}

export const adpScenario = new AdpScenario();
