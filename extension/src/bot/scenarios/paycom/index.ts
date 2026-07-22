import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { PAYCOM_SCENES } from "./scenes/constants";
import { paycomApplicationScene } from "./scenes/applicationScene";
import { paycomCandidateHomeScene } from "./scenes/candidateHomeScene";
import { paycomDescriptionScene } from "./scenes/descriptionScene";
import { paycomEmailSentScene } from "./scenes/emailSentScene";
import { paycomForgotPasswordScene } from "./scenes/forgotPasswordScene";
import { paycomPrerequisiteScene } from "./scenes/prerequisiteScene";
import { paycomQuickApplyScene } from "./scenes/quickApplyScene";
import { paycomResetPasswordScene } from "./scenes/resetPasswordScene";
import { paycomSignInScene } from "./scenes/signInScene";
import { paycomSignupScene } from "./scenes/signupScene";

const PAYCOM_PATH =
  /^\/v4\/ats\/web\.php\/portal\/[^/]+\/(?:jobs\/[^/]+|applications|password-reset\/[^/]+)\/?$/i;

/**
 * Paycom ATS scenario
 * (`…/portal/[portalId]/jobs/[jobId]`, `…/applications`, `…/password-reset/[token]`).
 */
export class PaycomScenario extends BotScenario {
  readonly id = "paycom";

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^(?:www\.)?paycomonline\.net$/i.test(parsed.hostname)) return false;
      return PAYCOM_PATH.test(parsed.pathname);
    } catch {
      return /paycomonline\.net\/v4\/ats\/web\.php\/portal\/[^/]+\/(?:jobs\/[^/?#]+|applications|password-reset\/[^/?#]+)/i.test(
        url
      );
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case PAYCOM_SCENES.description:
        await runScene(paycomDescriptionScene);
        break;
      case PAYCOM_SCENES.quickApply:
        await runScene(paycomQuickApplyScene);
        break;
      case PAYCOM_SCENES.signup:
        await runScene(paycomSignupScene);
        break;
      case PAYCOM_SCENES.signIn:
        await runScene(paycomSignInScene);
        break;
      case PAYCOM_SCENES.forgotPassword:
        await runScene(paycomForgotPasswordScene);
        break;
      case PAYCOM_SCENES.emailSent:
        await runScene(paycomEmailSentScene);
        break;
      case PAYCOM_SCENES.resetPassword:
        await runScene(paycomResetPasswordScene);
        break;
      case PAYCOM_SCENES.candidateHome:
        await runScene(paycomCandidateHomeScene);
        break;
      case PAYCOM_SCENES.prerequisite:
        await runScene(paycomPrerequisiteScene);
        break;
      case PAYCOM_SCENES.application:
        await runScene(paycomApplicationScene);
        break;
    }
  }
}

export const paycomScenario = new PaycomScenario();
