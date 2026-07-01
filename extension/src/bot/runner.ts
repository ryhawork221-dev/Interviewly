import {
  reportDone,
} from "./contentRequests";
import {
  clearStop,
  isStopped,
  loadPageConfig,
  loadPageRunning,
  requestStop,
  savePageConfig,
  setPageRunning,
} from "./pageSession";
import { selectScenario } from "./scenarios/registry";
import { DEFAULT_SCENES, type BotStartConfig, type Scene } from "./types";
import { sleep } from "./util";

const SCENE_WAIT_MS = 2500;
const MAX_SCENE_RETRY = 5;

let runnerActive = false;

export function stopBotRunner(): void {
  requestStop();
  setPageRunning(false);
}

export function maybeResumeBotApply(): void {
  if (!loadPageRunning() || runnerActive) return;
  void startBotRunner();
}

export async function startBotRunner(): Promise<void> {
  const config = loadPageConfig();
  if (!config) return;
  // Only one runner per page. bot.ts initializes at most once per page load
  // (runOnce guard), so a synchronous flag is enough to reject a duplicate
  // botStart within this context.
  if (runnerActive) return;

  runnerActive = true;
  clearStop();
  setPageRunning(true);

  try {
    await runLoop(config);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Bot apply failed";
    await reportDone(config.applicationId, "error", message);
  } finally {
    runnerActive = false;
    setPageRunning(false);
  }
}

async function runLoop(config: BotStartConfig): Promise<void> {
  const scenario = selectScenario(location.href);

  let scene: Scene = scenario?.detectScene() ?? DEFAULT_SCENES.unknown;
  let retry = 0;

  while (!isStopped()) {
    if (scene === DEFAULT_SCENES.unreachable) {
      location.reload();
      return;
    }
    if (scene === DEFAULT_SCENES.closed) {
      await reportDone(config.applicationId, "closed");
      return;
    }
    if (scene === DEFAULT_SCENES.success) {
      await reportDone(config.applicationId, "success");
      return;
    }

    if (scenario && scene !== DEFAULT_SCENES.unknown) {
      await scenario.handleScene(scene);
    }

    if (isStopped()) {
      await reportDone(config.applicationId, "stopped");
      return;
    }

    await sleep(SCENE_WAIT_MS);
    const current = scenario?.detectScene() ?? DEFAULT_SCENES.unknown;
    if (current === scene) {
      retry++;
      if (retry > MAX_SCENE_RETRY) throw new Error(`Stuck on scene "${scene}"`);
    } else {
      scene = current;
      retry = 0;
    }
  }

  await reportDone(config.applicationId, "stopped");
}

/** Persist a fresh botStart config and kick off the runner. */
export function handleBotStart(config: BotStartConfig): void {
  savePageConfig(config);
  setPageRunning(true);
  void startBotRunner();
}
