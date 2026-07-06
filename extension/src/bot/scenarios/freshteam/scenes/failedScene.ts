import type { BotSceneHandler } from "../../base";
import { hasApplyFailed } from "../dom";

/** Freshteam post-submit failure — reload and retry from the form. */
export class FreshteamFailedScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyFailed();
  }

  async next(): Promise<void> {
    console.log("[bot] application error alert — reloading page to retry");
    location.reload();
  }
}

export const freshteamFailedScene = new FreshteamFailedScene();
