import {
  reportDone,
} from "./contentRequests";
import { isClosedError, isWithheldError, WithheldError } from "./errors";
import {
  clearStop,
  clearTerminalReported,
  isStopped,
  isTerminalReported,
  loadPageConfig,
  requestStop,
  savePageConfig,
} from "./pageSession";
import {
  beginProgress,
  logProgress,
  resetProgress,
  setProgressScenario,
  setProgressScene,
} from "./progress";
import { selectScenario } from "./scenarios/registry";
import { waitForSceneTransition } from "./scenarios/base";
import { DEFAULT_SCENES, type BotStartConfig, type Scene } from "./types";
import { sleep } from "./util";

const DEFAULT_SCENE_WAIT_MS = 2500;
const MAX_SCENE_RETRY = 12;

let runnerActive = false;

export function stopBotRunner(): void {
  requestStop();
  logProgress("stop requested");
}

export function maybeResumeBotApply(): void {
  const config = loadPageConfig();
  if (!config || runnerActive || isTerminalReported(config.applicationId)) return;
  void startBotRunner();
}

const getStuckMessage = (scene: Scene) => `Stuck on scene "${scene}"`;

export async function startBotRunner(): Promise<void> {
  const config = loadPageConfig();
  if (!config) return;
  if (runnerActive || isTerminalReported(config.applicationId)) return;

  runnerActive = true;
  clearStop();

  const scenario = selectScenario(location.href);
  beginProgress({
    applicationId: config.applicationId,
    scenarioId: scenario?.id,
  });

  try {
    await runLoop(config);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Bot apply failed";
    if (isClosedError(e)) {
      await reportDone(config.applicationId, "closed");
    } else if (isWithheldError(e)) {
      await reportDone(config.applicationId, "withheld");
    } else {
      await reportDone(config.applicationId, "error", message);
    }
  } finally {
    runnerActive = false;
  }
}

async function runLoop(config: BotStartConfig): Promise<void> {
  const scenario = selectScenario(location.href);
  const sceneWaitMs = scenario?.sceneWaitMs ?? DEFAULT_SCENE_WAIT_MS;
  setProgressScenario(scenario?.id);

  let scene: Scene = scenario?.detectScene() ?? DEFAULT_SCENES.unknown;
  let retry = 0;
  let lastLoggedScene: Scene | null = null;

  while (!isStopped()) {
    setProgressScene(scene);
    if (scene !== lastLoggedScene) {
      logProgress(`scene ${scene}`, { scene, kind: "scene" });
      lastLoggedScene = scene;
    }

    if (scene === DEFAULT_SCENES.unreachable) {
      if (retry === MAX_SCENE_RETRY) {
        logProgress("reloading — stuck on unreachable page");
        location.reload();
        return;
      } else {
        logProgress("unreachable — waiting to retry");
        await sleep(sceneWaitMs);
      }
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
      const previousScene = scene;
      await scenario.handleScene(scene);

      if (isStopped()) {
        await reportDone(config.applicationId, "stopped");
        return;
      }

      const maxWaitMs = scenario.sceneTransitionMaxMs ?? scenario.sceneWaitMs * 2;
      logProgress("waiting for next scene");
      scene = await waitForSceneTransition(
        () => scenario.detectScene(),
        previousScene,
        maxWaitMs
      );
      retry = scene === previousScene ? retry + 1 : 0;
      if (retry > 0 && scene === previousScene) {
        logProgress(`still on ${scene} (retry ${retry})`);
      }
      if (retry > MAX_SCENE_RETRY) throw new Error(getStuckMessage(scene));
      continue;
    }

    if (isStopped()) {
      await reportDone(config.applicationId, "stopped");
      return;
    }

    logProgress(
      scene === DEFAULT_SCENES.unknown
        ? "waiting — unknown scene"
        : "waiting for scene to settle"
    );
    await sleep(sceneWaitMs);
    const current = scenario?.detectScene() ?? DEFAULT_SCENES.unknown;
    if (current === scene) {
      retry++;
      if (retry > MAX_SCENE_RETRY) throw new WithheldError(getStuckMessage(DEFAULT_SCENES.unknown));
    } else {
      scene = current;
      retry = 0;
    }
  }

  await reportDone(config.applicationId, "stopped");
}

/** Persist a fresh botStart config and kick off the runner. */
export function handleBotStart(config: BotStartConfig): void {
  clearTerminalReported();
  resetProgress();
  savePageConfig(config);
  void startBotRunner();
}
