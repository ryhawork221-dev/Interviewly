import { assertQuestionAnswers, buildQuestionsPayload } from "../../answers";
import { requestAnswers } from "../../contentRequests";
import { loadPageAnswers, mergePageAnswers } from "../../pageSession";
import { attachWorkdayResume, hasVisibleApplyFlowPage, setNativeValue, sleep } from "./dom";
import {
  extractQuestionsForm,
  fillQuestionsForm,
  validateQuestionsForm,
} from "./questionsForm";

const LOG_PREFIX = "[bot] workday myExperience";
const DELETE_XPATH = "//button[normalize-space(.)='Delete']";
const LINKEDIN_INPUT_ID = "socialNetworkAccounts--linkedInAccount";

export function hasMyExperiencePage(): boolean {
  return hasVisibleApplyFlowPage("applyFlowMyExpPage");
}

function getExperiencePageRoot(): Element | null {
  return document.querySelector('[data-automation-id="applyFlowMyExpPage"]');
}

/** Resume uploaded in the My Experience Resume/CV section. */
export function myExperienceResumeUploaded(): boolean {
  const root = getExperiencePageRoot();
  if (!root) return false;
  const section = root.querySelector('[data-automation-id="attachments-FileUpload"]');
  if (!section) return false;
  if (section.querySelector('[data-automation-id="file-upload-successful"]')) return true;
  const name = section.querySelector('[data-automation-id="file-upload-item-name"]');
  return (name?.textContent ?? "").trim().length > 0;
}

function getDeleteButton(): HTMLButtonElement | null {
  const root = getExperiencePageRoot() ?? document;
  const result = document.evaluate(
    DELETE_XPATH,
    root,
    null,
    XPathResult.FIRST_ORDERED_NODE_TYPE,
    null
  );
  const node = result.singleNodeValue;
  return node instanceof HTMLButtonElement ? node : null;
}

/** Click Delete buttons one at a time until none remain. */
export async function clickAllDeleteButtons(): Promise<number> {
  let clicked = 0;
  for (;;) {
    const btn = getDeleteButton();
    if (!btn) break;
    console.log(LOG_PREFIX, "clicking Delete button", { clicked: clicked + 1 });
    btn.click();
    clicked++;
    await sleep(200);
  }
  console.log(LOG_PREFIX, "delete buttons done", { clicked });
  return clicked;
}

function clearLinkedInProfile(): boolean {
  const el = document.getElementById(LINKEDIN_INPUT_ID);
  if (!(el instanceof HTMLInputElement)) return true;
  if (el.value.trim().length === 0) return true;

  console.log(LOG_PREFIX, "clearing LinkedIn profile", { value: el.value });
  el.focus();
  setNativeValue(el, "");
  el.blur();
  return el.value.trim().length === 0;
}

export async function ensureMyExperienceResume(
  dataBase64: string,
  filename: string
): Promise<boolean> {
  if (myExperienceResumeUploaded()) {
    console.log(LOG_PREFIX, "resume already uploaded");
    return true;
  }

  console.log(LOG_PREFIX, "uploading resume", { filename });
  if (!attachWorkdayResume(dataBase64, filename)) {
    console.error(LOG_PREFIX, "resume file input not found");
    return false;
  }
  return true;
}

function linkedInNeedsClear(): boolean {
  const el = document.getElementById(LINKEDIN_INPUT_ID);
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.value.trim().length === 0) return false;
  return el.getAttribute("aria-invalid") === "true";
}

/** Only latest Work Experience 1 / Education 1; skip older autofill entries. */
function includeMyExperienceField(fieldEl: Element): boolean {
  const panel = fieldEl.closest('[role="group"][aria-labelledby$="-panel"]');
  const panelLabel = panel?.getAttribute("aria-labelledby") ?? "";
  if (panelLabel.startsWith("Work-Experience-") && panelLabel !== "Work-Experience-1-panel") {
    return false;
  }
  if (panelLabel.startsWith("Education-") && panelLabel !== "Education-1-panel") {
    return false;
  }
  return true;
}

export async function myExperienceFormValid(): Promise<boolean> {
  const resume = myExperienceResumeUploaded();
  const deleteRemaining = getDeleteButton() != null;
  const linkedInInvalid = linkedInNeedsClear();
  const root = getExperiencePageRoot();
  const { valid: questionsValid, missing } = root
    ? await validateQuestionsForm({ root, includeField: includeMyExperienceField })
    : { valid: true, missing: [] as string[] };
  const valid = resume && !deleteRemaining && !linkedInInvalid && questionsValid;
  console.log(LOG_PREFIX, "validate", {
    valid,
    resume,
    deleteRemaining,
    linkedInInvalid,
    questionsValid,
    missing,
  });
  return valid;
}

async function fillMyExperienceRequiredQuestions(
  applicationId: string,
  qaPath: string
): Promise<void> {
  const root = getExperiencePageRoot();
  if (!root) return;

  let answers = { ...loadPageAnswers() };
  const fields = await extractQuestionsForm({
    root,
    loadSelectOptions: true,
    onlyInvalid: true,
    includeField: includeMyExperienceField,
  });
  if (fields.length === 0) {
    console.log(LOG_PREFIX, "no required fields to fill");
    return;
  }
  console.log(LOG_PREFIX, "required fields to fill", fields);

  const unanswered = fields.filter((f) => answers[f.id] == null);
  if (unanswered.length > 0) {
    if (!qaPath) throw new Error("Q&A path missing — My Experience required fields need answers");
    const raw = await requestAnswers(applicationId, buildQuestionsPayload(unanswered));
    answers = mergePageAnswers(raw);
    assertQuestionAnswers(unanswered, answers);
  }

  await fillQuestionsForm(answers, fields, root);
}

export async function prepareMyExperiencePage(
  dataBase64: string,
  filename: string,
  applicationId: string,
  qaPath: string
): Promise<void> {
  await clickAllDeleteButtons();
  clearLinkedInProfile();
  await ensureMyExperienceResume(dataBase64, filename);
  await fillMyExperienceRequiredQuestions(applicationId, qaPath);
}
