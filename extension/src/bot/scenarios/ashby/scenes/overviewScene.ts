import type { BotSceneHandler } from "../../base";
import { clickApplicationFormTab, isOverviewScene } from "../dom";

const VALIDATE_DELAY_MS = 1000;

/** Ashby job overview tab — return to the application form. */
export class AshbyOverviewScene implements BotSceneHandler {
  validateDelayMs = VALIDATE_DELAY_MS;

  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return isOverviewScene();
  }

  async next(): Promise<void> {
    clickApplicationFormTab();
  }
}

export const ashbyOverviewScene = new AshbyOverviewScene();
