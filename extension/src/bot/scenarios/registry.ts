import { type BotScenario } from "./base";
import { adpScenario } from "./adp";
import { applyToJobScenario } from "./applytojob";
import { ashbyScenario } from "./ashby";
import { bamboohrScenario } from "./bamboohr";
import { breezyScenario } from "./breezy";
import { careersPageScenario } from "./careerspage";
import { dayforceScenario } from "./dayforce";
import { doverScenario } from "./dover";
import { freshteamScenario } from "./freshteam";
import { gemScenario } from "./gem";
import { greenhouseScenario } from "./greenhouse";
import { gustoScenario } from "./gusto";
import { jobdivaScenario } from "./jobdiva";
import { jobviteScenario } from "./jobvite";
import { leverScenario } from "./lever";
import { paycomScenario } from "./paycom";
import { recruiteeScenario } from "./recruitee";
import { recruiterflowScenario } from "./recruiterflow";
import { ripplingScenario } from "./rippling";
import { smartrecruitersScenario } from "./smartrecruiters";
import { trinetHireScenario } from "./trinethire";
import { ultiproScenario } from "./ultipro";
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
  breezyScenario,
  careersPageScenario,
  dayforceScenario,
  doverScenario,
  freshteamScenario,
  gemScenario,
  greenhouseScenario,
  gustoScenario,
  jobdivaScenario,
  jobviteScenario,
  leverScenario,
  paycomScenario,
  recruiteeScenario,
  recruiterflowScenario,
  ripplingScenario,
  smartrecruitersScenario,
  trinetHireScenario,
  ultiproScenario,
  workdayScenario,
  workableScenario,
];

export function selectScenario(url: string): BotScenario | null {
  return SCENARIOS.find((s) => s.matches(url)) ?? null;
}
