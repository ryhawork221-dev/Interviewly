import { type BotScenario } from "./base";
import { adpScenario } from "./adp";
import { applyToJobScenario } from "./applytojob";
import { ashbyScenario } from "./ashby";
import { bamboohrScenario } from "./bamboohr";
import { freshteamScenario } from "./freshteam";
import { gemScenario } from "./gem";
import { greenhouseScenario } from "./greenhouse";
import { jobdivaScenario } from "./jobdiva";
import { leverScenario } from "./lever";
import { ripplingScenario } from "./rippling";
import { smartrecruitersScenario } from "./smartrecruiters";
import { workdayScenario } from "./workday";
import { workableScenario } from "./workable";

/**
 * Registered ATS scenarios. Add new scenarios here; the first whose `matches`
 * returns true for the current URL handles the page.
 */
export const SCENARIOS: BotScenario[] = [
  adpScenario,
  applyToJobScenario,
  ashbyScenario,
  bamboohrScenario,
  freshteamScenario,
  gemScenario,
  greenhouseScenario,
  jobdivaScenario,
  leverScenario,
  ripplingScenario,
  smartrecruitersScenario,
  workdayScenario,
  workableScenario,
];

export function selectScenario(url: string): BotScenario | null {
  return SCENARIOS.find((s) => s.matches(url)) ?? null;
}
