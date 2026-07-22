import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { isDayforceJobUrl } from "./dom";
import { detectScene } from "./scenes";
import { DAYFORCE_SCENES, isQuestionnaireScene } from "./scenes/constants";
import { dayforceCandidateInfoScene } from "./scenes/candidateInfoScene";
import { dayforceDescriptionScene } from "./scenes/descriptionScene";
import { dayforceFlowSelectionScene } from "./scenes/flowSelectionScene";
import { dayforcePrivacyPolicyScene } from "./scenes/privacyPolicyScene";
import { dayforceQuestionnaireScene } from "./scenes/questionnaireScene";
import { dayforceRecaptchaScene } from "./scenes/recaptchaScene";
import { dayforceSmsConsentScene } from "./scenes/smsConsentScene";
import { dayforceSubmitScene } from "./scenes/submitScene";

/**
 * Dayforce HCM ATS scenario
 * (`https://jobs.dayforcehcm.com/[locale?]/[org]/[orgId]/jobs/[jobId]/apply`).
 */
export class DayforceScenario extends BotScenario {
  readonly id = "dayforce";

  /** Resume upload + ant-select / questionnaire transitions can take a moment. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 20000;

  matches(url: string): boolean {
    return isDayforceJobUrl(url);
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    if (isQuestionnaireScene(scene)) {
      await runScene(dayforceQuestionnaireScene);
      return;
    }

    switch (scene) {
      case DAYFORCE_SCENES.description:
        await runScene(dayforceDescriptionScene);
        break;
      case DAYFORCE_SCENES.flowSelection:
        await runScene(dayforceFlowSelectionScene);
        break;
      case DAYFORCE_SCENES.privacyPolicy:
        await runScene(dayforcePrivacyPolicyScene);
        break;
      case DAYFORCE_SCENES.smsConsent:
        await runScene(dayforceSmsConsentScene);
        break;
      case DAYFORCE_SCENES.candidateInfo:
        await runScene(dayforceCandidateInfoScene);
        break;
      case DAYFORCE_SCENES.submit:
        await runScene(dayforceSubmitScene);
        break;
      case DAYFORCE_SCENES.recaptcha:
        await runScene(dayforceRecaptchaScene);
        break;
    }
  }
}

export const dayforceScenario = new DayforceScenario();
