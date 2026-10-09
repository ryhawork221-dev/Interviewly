import { assertQuestionAnswers } from "../../answers";
import { requestAnswers } from "../../contentRequests";
import { WithheldError } from "../../errors";
import { loadPageAnswers } from "../../pageSession";
import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
} from "../../types";
import {
  attachWorkdayResume,
  checkInputById,
  clearInputById,
  dateWrapperIsValid,
  fillInputById,
  fillWorkdayDateWrapper,
  hasVisibleApplyFlowPage,
  isWorkdayElementVisible,
  multiselectHasValue,
  sleep,
} from "./dom";
import {
  extractQuestionsForm,
  fillQuestionsForm,
  validateQuestionsForm,
} from "./questionsForm";
import {
  buttonSelectFilled,
  fillButtonListbox,
  fillSearchableMultiselect,
} from "./select";

const LOG_PREFIX = "[bot] workday myExperience";
const DELETE_XPATH = "//button[normalize-space(.)='Delete']";
const LINKEDIN_INPUT_ID = "socialNetworkAccounts--linkedInAccount";
/** Tenants use either "Work Experience" or "Professional Experience" labels. */
const WORK_EXPERIENCE_PANELS = [
  {
    section: "Professional-Experience-section",
    panel: "Professional-Experience-1-panel",
  },
  { section: "Work-Experience-section", panel: "Work-Experience-1-panel" },
] as const;
/** Panels we keep and fill — their Delete buttons must not block validation. */
const KEPT_PANEL_LABELS = new Set([
  "Work-Experience-1-panel",
  "Professional-Experience-1-panel",
  "Education-1-panel",
]);
/** First education row. Tenants retitle it (e.g. Highest-Level-of-COMPLETED-Education-1-panel). */
const EDUCATION_PANEL_SUFFIX = "Education-1-panel";
const EDUCATION_SECTION_SUFFIX = "Education-section";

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

function isEducationPanelLabel(label: string): boolean {
  return label === "Education-1-panel" || label.endsWith(EDUCATION_PANEL_SUFFIX);
}

function isKeptPanelDeleteButton(btn: Element): boolean {
  const panel = btn.closest('[role="group"][aria-labelledby$="-panel"]');
  const label = panel?.getAttribute("aria-labelledby") ?? "";
  return KEPT_PANEL_LABELS.has(label) || isEducationPanelLabel(label);
}

/** Extra autofill rows (Work Experience 2+, Education 2+, Languages, …) — not WE1/Edu1. */
function getExtraEntryDeleteButton(): HTMLButtonElement | null {
  const root = getExperiencePageRoot() ?? document;
  const result = document.evaluate(
    DELETE_XPATH,
    root,
    null,
    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    null
  );
  for (let i = 0; i < result.snapshotLength; i++) {
    const node = result.snapshotItem(i);
    if (!(node instanceof HTMLButtonElement)) continue;
    if (isKeptPanelDeleteButton(node)) continue;
    return node;
  }
  return null;
}

/** Click Delete on extra entries only; leave Work Experience 1 / Education 1 intact. */
export async function clickAllDeleteButtons(): Promise<number> {
  let clicked = 0;
  for (;;) {
    const btn = getExtraEntryDeleteButton();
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

  const before = el.value;
  // Always run the clear/commit cycle — DOM can look empty while Workday form state still holds a URL.
  if (before.trim().length > 0) {
    console.log(LOG_PREFIX, "clearing LinkedIn profile", { value: before });
  } else {
    console.log(LOG_PREFIX, "committing empty LinkedIn profile");
  }
  return clearInputById(LINKEDIN_INPUT_ID);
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

/** Any LinkedIn value blocks Next — autofill URLs are often invalid and must stay empty. */
function linkedInNeedsClear(): boolean {
  const el = document.getElementById(LINKEDIN_INPUT_ID);
  if (!(el instanceof HTMLInputElement)) return false;
  return el.value.trim().length > 0;
}

/** Clear LinkedIn right before Next so commitUncommittedInputs cannot reintroduce it. */
export function ensureLinkedInCleared(): boolean {
  return clearLinkedInProfile();
}

/** Q&A only for leftover fields — experience/education/skills are filled deterministically. */
function includeMyExperienceQaField(fieldEl: Element): boolean {
  const panel = fieldEl.closest('[role="group"][aria-labelledby$="-panel"]');
  const panelLabel = panel?.getAttribute("aria-labelledby") ?? "";
  if (
    panelLabel.startsWith("Work-Experience-") ||
    panelLabel.startsWith("Professional-Experience-") ||
    panelLabel.startsWith("Education-") ||
    isEducationPanelLabel(panelLabel) ||
    panelLabel.startsWith("Certifications-")
  ) {
    return false;
  }
  if (fieldEl.closest(`[aria-labelledby$="${EDUCATION_SECTION_SUFFIX}"]`)) {
    return false;
  }
  if (fieldEl.closest('[aria-labelledby="Certifications-section"]')) {
    return false;
  }
  if (
    fieldEl.getAttribute("data-automation-id") === "formField-skills" ||
    fieldEl.closest('[aria-labelledby="Skills-section"]')
  ) {
    return false;
  }
  return true;
}

/** Resume experience is newest-first; take the latest role with a title or company. */
function primaryExperience(resume: BotApplicationResume): BotExperienceItem | null {
  const items = resume.experience ?? [];
  return items.find((item) => item.title?.trim() || item.company?.trim()) ?? null;
}

function findWorkExperiencePanel(root: Element): Element | null {
  for (const { panel } of WORK_EXPERIENCE_PANELS) {
    const existing = panelByLabel(root, panel);
    if (existing) return existing;
  }
  return null;
}

async function ensureWorkExperiencePanel(root: Element): Promise<Element | null> {
  const existing = findWorkExperiencePanel(root);
  if (existing) return existing;

  for (const { section, panel } of WORK_EXPERIENCE_PANELS) {
    const created = await ensurePanel(root, section, panel);
    if (created) return created;
  }
  return null;
}

function primaryEducation(resume: BotApplicationResume): BotEducationItem | null {
  const items = resume.education ?? [];
  return items.find((item) => item.school?.trim() || item.degree?.trim()) ?? null;
}

function findEducationPanel(root: Element): Element | null {
  return root.querySelector(`[role="group"][aria-labelledby$="${EDUCATION_PANEL_SUFFIX}"]`);
}

function findEducationSection(root: Element): Element | null {
  return root.querySelector(`[role="group"][aria-labelledby$="${EDUCATION_SECTION_SUFFIX}"]`);
}

async function ensureEducationPanel(root: Element): Promise<Element | null> {
  const existing = findEducationPanel(root);
  if (existing) return existing;

  const section = findEducationSection(root);
  if (!section) return null;

  const add = section.querySelector<HTMLButtonElement>('button[data-automation-id="add-button"]');
  if (!add) return null;

  console.log(LOG_PREFIX, "clicking Add for education panel");
  add.click();
  await sleep(500);
  return findEducationPanel(root);
}

function isExactDateFormat(dateStr: string): boolean {
  const s = dateStr.trim();
  if (!s) return false;
  if (/^\d{4}-\d{1,2}(-\d{1,2})?$/.test(s)) return true;
  if (/^\d{1,2}\/\d{4}$/.test(s)) return true;
  if (/^\d{4}$/.test(s)) return true;
  if (/^[A-Za-z]+\s+\d{4}$/.test(s)) return true;
  return false;
}

/** Empty, Present/Current, or not a parseable end date → currently work here. */
function isCurrentRole(endDate?: string): boolean {
  const value = (endDate ?? "").trim();
  if (!value) return true;
  if (/present|current|now/i.test(value)) return true;
  return !isExactDateFormat(value);
}

function parseYearMonth(dateStr?: string): { month?: number; year?: number } | null {
  const s = (dateStr ?? "").trim();
  if (!s || /present|current|now/i.test(s)) return null;

  let m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) return { year: Number(m[1]), month: Number(m[2]) };

  m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return { year: Number(m[2]), month: Number(m[1]) };

  m = s.match(/^(\d{4})$/);
  if (m) return { year: Number(m[1]) };

  m = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const months = [
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
    ];
    const idx = months.findIndex((name) => name.startsWith(m![1].toLowerCase().slice(0, 3)));
    if (idx >= 0) return { year: Number(m[2]), month: idx + 1 };
  }

  return null;
}

function panelByLabel(root: Element, labelledBy: string): Element | null {
  return root.querySelector(`[role="group"][aria-labelledby="${labelledBy}"]`);
}

function sectionByLabel(root: Element, labelledBy: string): Element | null {
  return root.querySelector(`[role="group"][aria-labelledby="${labelledBy}"]`);
}

async function ensurePanel(
  root: Element,
  sectionId: string,
  panelId: string
): Promise<Element | null> {
  const existing = panelByLabel(root, panelId);
  if (existing) return existing;

  const section = sectionByLabel(root, sectionId);
  if (!section) return null;

  const add = section.querySelector<HTMLButtonElement>('button[data-automation-id="add-button"]');
  if (!add) return null;

  console.log(LOG_PREFIX, "clicking Add for panel", { panelId });
  add.click();
  await sleep(500);
  return panelByLabel(root, panelId);
}

function formField(panel: Element, ...names: string[]): Element | null {
  for (const name of names) {
    const el = panel.querySelector(`[data-automation-id="formField-${name}"]`);
    if (el) return el;
  }
  return null;
}

function isMultiselectField(field: Element): boolean {
  return field.querySelector('[data-automation-id="multiSelectContainer"]') != null;
}

function isRequiredField(fieldEl: Element): boolean {
  if (fieldEl.querySelector('.requiredAsterisk, abbr[title="required"], abbr[class*="required"]')) {
    return true;
  }
  for (const label of fieldEl.querySelectorAll("label, legend")) {
    if (label.querySelector("abbr")?.textContent?.includes("*")) return true;
  }
  return Boolean(fieldEl.querySelector('[aria-required="true"]'));
}

function fieldVisible(fieldEl: Element | null): boolean {
  return fieldEl != null && isWorkdayElementVisible(fieldEl);
}

function textInputInField(field: Element): HTMLInputElement | HTMLTextAreaElement | null {
  const el = field.querySelector("input:not([type='checkbox']):not([type='hidden']):not([type='file']), textarea");
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
}

function dateWrapperInField(field: Element): Element | null {
  return field.querySelector('[data-automation-id="dateInputWrapper"]');
}

function controlIdInField(field: Element): string | null {
  const el =
    field.querySelector<HTMLElement>("input[id], button[id], textarea[id]") ??
    field.querySelector<HTMLElement>("[id]");
  return el?.id || null;
}

function textFieldNeedsFill(field: Element | null): boolean {
  if (!fieldVisible(field) || !field || !isRequiredField(field)) return false;
  const input = textInputInField(field);
  return !input || input.value.trim().length === 0;
}

function dateFieldNeedsFill(field: Element | null): boolean {
  if (!fieldVisible(field) || !field || !isRequiredField(field)) return false;
  return !dateWrapperIsValid(dateWrapperInField(field));
}

function multiselectFieldNeedsFill(field: Element | null): boolean {
  if (!fieldVisible(field) || !field || !isRequiredField(field)) return false;
  const id = controlIdInField(field);
  return !id || !multiselectHasValue(id);
}

function buttonFieldNeedsFill(field: Element | null): boolean {
  if (!fieldVisible(field) || !field || !isRequiredField(field)) return false;
  const id = controlIdInField(field);
  return !id || !buttonSelectFilled(id, undefined, true);
}

function formFieldFilled(field: Element): boolean {
  if (!fieldVisible(field)) return true;
  if (!isRequiredField(field)) return true;

  const checkbox = field.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox) return true;

  const dateWrapper = dateWrapperInField(field);
  if (dateWrapper) return dateWrapperIsValid(dateWrapper);

  const controlId = controlIdInField(field);
  if (controlId && field.querySelector('[data-automation-id="multiSelectContainer"]')) {
    return multiselectHasValue(controlId);
  }
  if (controlId && field.querySelector('button[aria-haspopup="listbox"]')) {
    return buttonSelectFilled(controlId, undefined, true);
  }

  const input = textInputInField(field);
  return Boolean(input?.value.trim());
}

function panelRequiredFieldsValid(panel: Element | null): boolean {
  if (!panel) return true;
  for (const field of panel.querySelectorAll('[data-automation-id^="formField-"]')) {
    if (!formFieldFilled(field)) return false;
  }
  return true;
}

async function fillDateFromResume(field: Element | null, dateStr?: string): Promise<boolean> {
  if (!fieldVisible(field) || !field) return true;
  const wrapper = dateWrapperInField(field);
  if (!wrapper) return false;

  const parsed = parseYearMonth(dateStr);
  if (!parsed?.year) {
    console.log(LOG_PREFIX, "date parse failed", { dateStr });
    return false;
  }

  const hasMonth = Boolean(
    wrapper.querySelector('[data-automation-id="dateSectionMonth-input"]')
  );
  const month = hasMonth ? (parsed.month ?? 1) : 1;
  const date = new Date(parsed.year, month - 1, 1);
  const ok = await fillWorkdayDateWrapper(wrapper, date);
  console.log(LOG_PREFIX, "filled date", { dateStr, ok, year: parsed.year, month });
  return ok;
}

function pickDegreeOption(options: string[], degree: string): string {
  const want = degree.trim().toLowerCase();
  if (!want) return options[0] ?? "";

  const exact = options.find((o) => o.trim().toLowerCase() === want);
  if (exact) return exact;

  const partial = options.find((o) => {
    const t = o.trim().toLowerCase();
    return t.includes(want) || want.includes(t);
  });
  if (partial) return partial;

  // "Master of Science" → "Masters" / "Master's"
  if (/master/.test(want)) {
    const masters = options.find((o) => /master/i.test(o));
    if (masters) return masters;
  }
  if (/bachelor|b\.?s\.?|b\.?a\.?/i.test(want)) {
    const bachelors = options.find((o) => /bachelor/i.test(o));
    if (bachelors) return bachelors;
  }
  if (/ph\.?d|doctor/i.test(want)) {
    const phd = options.find((o) => /ph\.?d|doctor/i.test(o));
    if (phd) return phd;
  }
  if (/associate/i.test(want)) {
    const assoc = options.find((o) => /associate/i.test(o));
    if (assoc) return assoc;
  }

  return options[0] ?? "";
}

async function fillWorkExperienceFromResume(
  root: Element,
  exp: BotExperienceItem
): Promise<void> {
  const panel = await ensureWorkExperiencePanel(root);
  if (!panel) {
    console.log(LOG_PREFIX, "no Work Experience 1 panel");
    return;
  }

  const jobTitle = formField(panel, "jobTitle");
  const company = formField(panel, "companyName");
  const location = formField(panel, "location");
  const currently = formField(panel, "currentlyWorkHere");
  const startDate = formField(panel, "startDate");
  const endDate = formField(panel, "endDate");
  const roleDescription = formField(panel, "roleDescription");

  if (textFieldNeedsFill(jobTitle) && exp.title?.trim()) {
    const id = controlIdInField(jobTitle!);
    if (id) fillInputById(id, exp.title.trim());
  }
  if (textFieldNeedsFill(company) && exp.company?.trim()) {
    const id = controlIdInField(company!);
    if (id) fillInputById(id, exp.company.trim());
  }
  if (textFieldNeedsFill(location) && exp.location?.trim()) {
    const id = controlIdInField(location!);
    if (id) fillInputById(id, exp.location.trim());
  }

  if (dateFieldNeedsFill(startDate)) {
    await fillDateFromResume(startDate, exp.startDate);
  }

  const current = isCurrentRole(exp.endDate);
  console.log(LOG_PREFIX, "work experience current role?", { current, endDate: exp.endDate });

  if (current) {
    const checkbox = currently?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (checkbox?.id) {
      checkInputById(checkbox.id);
      await sleep(300);
    }
  } else if (dateFieldNeedsFill(endDate)) {
    await fillDateFromResume(endDate, exp.endDate);
  }

  if (textFieldNeedsFill(roleDescription)) {
    const desc = (exp.descriptionLines ?? []).map((l) => l.trim()).filter(Boolean).join("\n");
    if (desc) {
      const id = controlIdInField(roleDescription!);
      if (id) {
        fillInputById(id, desc);
        console.log(LOG_PREFIX, "filled role description from resume");
      }
    }
  }
}

/** Required skills multiselect: search "software engineer", else "information"; pick first option. */
async function fillRequiredSkills(root: Element): Promise<void> {
  const section = sectionByLabel(root, "Skills-section");
  if (!section) return;

  const field =
    formField(section, "skills") ??
    section.querySelector('[data-automation-id="formField-skills"]');
  if (!field || !fieldVisible(field) || !isRequiredField(field)) return;
  if (!multiselectFieldNeedsFill(field)) {
    console.log(LOG_PREFIX, "skills already filled");
    return;
  }

  const id = controlIdInField(field);
  if (!id) return;

  console.log(LOG_PREFIX, "filling required skills");
  let ok = await fillSearchableMultiselect(id, "software engineer", {
    field: "Skills",
    inputId: id,
  });
  if (!ok) {
    ok = await fillSearchableMultiselect(id, "information", {
      field: "Skills",
      inputId: id,
    });
  }
  console.log(LOG_PREFIX, "skills fill done", { ok });
}

/** Required Certification is a Workday catalog prompt we cannot fill — withhold. */
function requiredCertificationUnfilled(root: Element | null): boolean {
  if (!root) return false;
  const section = sectionByLabel(root, "Certifications-section");
  if (!section) return false;

  const field =
    formField(section, "certification") ??
    section.querySelector('[data-automation-id="formField-certification"]');
  if (field && fieldVisible(field) && isRequiredField(field) && !formFieldFilled(field)) {
    return true;
  }

  for (const other of section.querySelectorAll('[data-automation-id^="formField-"]')) {
    if (!formFieldFilled(other)) return true;
  }
  return false;
}

function assertNoRequiredCertification(root: Element | null): void {
  if (!requiredCertificationUnfilled(root)) return;
  console.log(LOG_PREFIX, "required Certification field present — withholding");
  throw new WithheldError("Workday My Experience requires a Certification");
}

function skillsSectionValid(root: Element | null): boolean {
  if (!root) return true;
  const section = sectionByLabel(root, "Skills-section");
  if (!section) return true;
  const field = section.querySelector('[data-automation-id="formField-skills"]');
  if (!field) return true;
  return formFieldFilled(field);
}

async function fillPromptQueries(
  inputId: string,
  field: string,
  queries: { text: string; pickFirstOnMiss: boolean }[]
): Promise<boolean> {
  for (const query of queries) {
    const text = query.text.trim();
    if (!text) continue;
    const ok = await fillSearchableMultiselect(
      inputId,
      text,
      { field, inputId },
      query.pickFirstOnMiss
    );
    if (ok) return true;
  }
  return false;
}

async function fillEducationFromResume(root: Element, edu: BotEducationItem): Promise<void> {
  const panel = await ensureEducationPanel(root);
  if (!panel) {
    console.log(LOG_PREFIX, "no Education 1 panel");
    return;
  }

  const school = formField(panel, "school", "schoolName");
  const degree = formField(panel, "degree");
  const fieldOfStudy = formField(panel, "fieldOfStudy");
  const firstYear = formField(panel, "firstYearAttended");
  const lastYear = formField(panel, "lastYearAttended");

  const schoolName = edu.school?.trim() ?? "";
  if (school && isMultiselectField(school) && multiselectFieldNeedsFill(school)) {
    const id = controlIdInField(school);
    if (id) {
      const ok = await fillPromptQueries(id, "School or University", [
        { text: schoolName, pickFirstOnMiss: false },
        { text: "USA", pickFirstOnMiss: true },
        { text: "Other", pickFirstOnMiss: true },
      ]);
      console.log(LOG_PREFIX, "filled school (multiselect)", { school: schoolName, ok });
    }
  } else if (school && schoolName && !isMultiselectField(school)) {
    // Some tenants use plain text (formField-schoolName) instead of multiselect.
    const input = textInputInField(school);
    if (input && !input.value.trim()) {
      const id = controlIdInField(school);
      if (id) {
        fillInputById(id, schoolName);
        console.log(LOG_PREFIX, "filled school (text)", { school: schoolName, id });
      }
    }
  }

  if (buttonFieldNeedsFill(degree) && edu.degree?.trim()) {
    const id = controlIdInField(degree!);
    if (id) {
      const want = edu.degree.trim();
      const ok = await fillButtonListbox(
        id,
        (options) => pickDegreeOption(options, want),
        false,
        { field: "Degree", buttonId: id }
      );
      console.log(LOG_PREFIX, "filled degree", { degree: want, ok });
    }
  }

  if (multiselectFieldNeedsFill(fieldOfStudy)) {
    const id = controlIdInField(fieldOfStudy!);
    if (id) {
      const major = edu.major?.trim() ?? "";
      const ok = await fillPromptQueries(id, "Field of Study", [
        { text: major, pickFirstOnMiss: false },
        { text: "General Studies", pickFirstOnMiss: true },
        { text: "information", pickFirstOnMiss: true },
      ]);
      console.log(LOG_PREFIX, "filled field of study", { major, ok });
    }
  }

  const fallbackStart = String(new Date().getFullYear() - 4);
  const fallbackEnd = String(new Date().getFullYear());
  const startDate = parseYearMonth(edu.startDate)?.year
    ? edu.startDate
    : fallbackStart;
  const endDate = parseYearMonth(edu.endDate)?.year ? edu.endDate : fallbackEnd;
  if (dateFieldNeedsFill(firstYear)) {
    await fillDateFromResume(firstYear, startDate);
  }
  if (dateFieldNeedsFill(lastYear)) {
    await fillDateFromResume(lastYear, endDate);
  }
}

export async function fillExperienceEducationFromResume(
  resume: BotApplicationResume
): Promise<void> {
  const root = getExperiencePageRoot();
  if (!root) return;

  const exp = primaryExperience(resume);
  if (exp) {
    console.log(LOG_PREFIX, "filling Work Experience 1 from resume", exp);
    await fillWorkExperienceFromResume(root, exp);
  } else {
    console.log(LOG_PREFIX, "no primary experience in applicationResume");
  }

  const edu = primaryEducation(resume);
  if (edu) {
    console.log(LOG_PREFIX, "filling Education 1 from resume", edu);
    await fillEducationFromResume(root, edu);
  } else {
    console.log(LOG_PREFIX, "no primary education in applicationResume");
  }

  await fillRequiredSkills(root);
}

function experienceEducationValid(root: Element | null): boolean {
  if (!root) return true;
  const we = findWorkExperiencePanel(root);
  const edu = findEducationPanel(root);
  return panelRequiredFieldsValid(we) && panelRequiredFieldsValid(edu) && skillsSectionValid(root);
}

export async function myExperienceFormValid(): Promise<boolean> {
  const resume = myExperienceResumeUploaded();
  const deleteRemaining = getExtraEntryDeleteButton() != null;
  const linkedInInvalid = linkedInNeedsClear();
  const root = getExperiencePageRoot();
  assertNoRequiredCertification(root);
  const expEduValid = experienceEducationValid(root);
  const { valid: questionsValid, missing } = root
    ? await validateQuestionsForm({ root, includeField: includeMyExperienceQaField })
    : { valid: true, missing: [] as string[] };
  const valid =
    resume && !deleteRemaining && !linkedInInvalid && expEduValid && questionsValid;
  console.log(LOG_PREFIX, "validate", {
    valid,
    resume,
    deleteRemaining,
    linkedInInvalid,
    expEduValid,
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
    includeField: includeMyExperienceQaField,
  });
  if (fields.length === 0) {
    console.log(LOG_PREFIX, "no required Q&A fields to fill");
    return;
  }
  console.log(LOG_PREFIX, "required Q&A fields to fill", fields);

  const unanswered = fields.filter((f) => answers[f.id] == null);
  if (unanswered.length > 0) {
    if (!qaPath) throw new Error("Q&A path missing — My Experience required fields need answers");
    answers = await requestAnswers(applicationId, unanswered);
    assertQuestionAnswers(unanswered, answers);
  }

  await fillQuestionsForm(answers, fields, root);
}

export async function prepareMyExperiencePage(
  dataBase64: string,
  filename: string,
  applicationId: string,
  qaPath: string,
  applicationResume: BotApplicationResume
): Promise<void> {
  assertNoRequiredCertification(getExperiencePageRoot());
  await clickAllDeleteButtons();
  await ensureMyExperienceResume(dataBase64, filename);
  await fillExperienceEducationFromResume(applicationResume);
  await fillMyExperienceRequiredQuestions(applicationId, qaPath);
  // Clear after resume/autofill — uploading can re-populate LinkedIn after an early clear.
  clearLinkedInProfile();
}
