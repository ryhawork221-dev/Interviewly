import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { JOBVITE_SCENES } from "./scenes/constants";
import { jobviteConsentScene } from "./scenes/consentScene";
import { jobviteDescriptionScene } from "./scenes/descriptionScene";
import { jobviteEeoScene } from "./scenes/eeoScene";
import { jobvitePersonalInfoScene } from "./scenes/personalInfoScene";
import { jobviteQuestionsScene } from "./scenes/questionsScene";

/**
 * Jobvite ATS scenario
 * (https://jobs.jobvite.com/[org]/job/[jobId] and .../apply).
 */
export class JobviteScenario extends BotScenario {
  readonly id = "jobvite";

  /** Resume upload + Angular step transitions can be slow. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 15000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/jobs\.jobvite\.com$/i.test(parsed.hostname)) return false;
      // Closed jobs redirect to /careers/[org]/jobs?error=404
      if (parsed.searchParams.get("error") === "404") return true;
      return /^\/[^/]+\/job\/[^/]+(?:\/(?:apply|applyConfirmation|duplicateApplication))?\/?$/i.test(
        parsed.pathname
      );
    } catch {
      return (
        /jobs\.jobvite\.com\/[^/]+\/job\/[^/?#]+(?:\/(?:apply|applyConfirmation|duplicateApplication))?/i.test(
          url
        ) || /jobs\.jobvite\.com\/.*[?&]error=404(?:&|$|#)/i.test(url)
      );
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case JOBVITE_SCENES.description:
        await runScene(jobviteDescriptionScene);
        break;
      case JOBVITE_SCENES.consent:
        await runScene(jobviteConsentScene);
        break;
      case JOBVITE_SCENES.personalInfo:
        await runScene(jobvitePersonalInfoScene);
        break;
      case JOBVITE_SCENES.eeo:
        await runScene(jobviteEeoScene);
        break;
      case JOBVITE_SCENES.questions:
        await runScene(jobviteQuestionsScene);
        break;
    }
  }
}

export const jobviteScenario = new JobviteScenario();
