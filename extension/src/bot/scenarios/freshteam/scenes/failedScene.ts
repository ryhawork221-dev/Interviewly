import type { BotSceneHandler } from "../../base";
import { WithheldError } from "../../../errors";
import {
  getFreshteamRetryCount,
  hasApplyFailed,
  reloadWithFreshteamRetry,
} from "../dom";

const FRESHTEAM_MAX_SUBMISSION_RELOADS = 3;

/** Freshteam post-submit failure — reload up to 3 times, then withhold. */
export class FreshteamFailedScene implements BotSceneHandler {
  async make(): Promise<void> {}

  async validate(): Promise<boolean> {
    return hasApplyFailed();
  }

  async next(): Promise<void> {
    const retry = getFreshteamRetryCount();
    if (retry >= FRESHTEAM_MAX_SUBMISSION_RELOADS) {
      throw new WithheldError(
        `Freshteam application still failing after ${FRESHTEAM_MAX_SUBMISSION_RELOADS} reload retries`
      );
    }
    const nextRetry = retry + 1;
    console.log("[bot] application error alert — reloading page to retry", {
      retry: nextRetry,
      max: FRESHTEAM_MAX_SUBMISSION_RELOADS,
    });
    reloadWithFreshteamRetry(nextRetry);
  }
}

export const freshteamFailedScene = new FreshteamFailedScene();
