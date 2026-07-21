import type { Scene } from "../../types";
import { BotScenario, runScene } from "../base";
import { detectScene } from "./scenes";
import { GUSTO_SCENES } from "./scenes/constants";
import { gustoDescriptionScene } from "./scenes/descriptionScene";
import { gustoFormScene } from "./scenes/formScene";

/**
 * Gusto ATS scenario
 * (`jobs.gusto.com/postings/[slug]/applicants/new`,
 * success at `…/applicants`).
 */
export class GustoScenario extends BotScenario {
  readonly id = "gusto";

  /** Resume upload can take a moment before the filename label appears. */
  readonly sceneWaitMs = 4000;
  readonly sceneTransitionMaxMs = 12000;

  matches(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (!/^jobs\.gusto\.com$/i.test(parsed.hostname)) return false;
      return /^\/postings\/[^/]+(?:\/applicants(?:\/new)?)?\/?$/i.test(parsed.pathname);
    } catch {
      return /jobs\.gusto\.com\/postings\/[^/?#]+(?:\/applicants(?:\/new)?)?/i.test(url);
    }
  }

  detectScene(): Scene {
    return detectScene();
  }

  async handleScene(scene: Scene): Promise<void> {
    switch (scene) {
      case GUSTO_SCENES.description:
        await runScene(gustoDescriptionScene);
        break;
      case GUSTO_SCENES.form:
        await runScene(gustoFormScene);
        break;
    }
  }
}

export const gustoScenario = new GustoScenario();
