// Dayforce HCM ATS (jobs.dayforcehcm.com) DOM helpers.

import { findAnswerForField } from "../../answers";
import type {
  BotApplicationResume,
  BotEducationItem,
  BotExperienceItem,
  BotFormField,
  BotProfileDetail,
} from "../../types";
import {
  DAYFORCE_CANDIDATE_SOURCE_DETAILS,
  DAYFORCE_CANDIDATE_SOURCE_PREFERENCES,
  DAYFORCE_COMBOBOX_IDS,
  DAYFORCE_COUNTRY,
  DAYFORCE_DROPDOWN_CLASSES,
  DAYFORCE_FIELDS,
  DAYFORCE_INPUT_IDS,
  DAYFORCE_PHONE_COUNTRY,
  DAYFORCE_PREFERRED_CONTACT,
  DAYFORCE_SELECT_TEST_IDS,
  DAYFORCE_TEXT_TEST_IDS,
  type DayforceFieldId,
  buildCandidateInfoValues,
  isCurrentRole,
  isRemoteLikeCity,
  pickGenderOption,
  pickRaceOption,
  resolveStateOptionLabel,
  resolveWorkHistoryLocation,
  toIsoDate,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function byTestId<T extends Element = Element>(testId: string, root: ParentNode = document): T | null {
  return root.querySelector<T>(`[test-id="${CSS.escape(testId)}"]`);
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

// --- URL helpers -----------------------------------------------------------

const LOCALE_RE = /^[a-z]{2}-[A-Za-z]{2}$/i;

export type DayforceJobParts = {
  locale?: string;
  org: string;
  orgId: string;
  jobId: string;
  /** Path segments after the job id (e.g. apply, manualApplication). */
  tail: string[];
};

/** Parse `/[locale?]/[org]/[orgId]/jobs/[jobId]/…`. */
export function parseDayforceJobPath(pathname: string = location.pathname): DayforceJobParts | null {
  const parts = pathname.replace(/\/$/, "").split("/").filter(Boolean);
  let i = 0;
  let locale: string | undefined;
  if (parts[0] && LOCALE_RE.test(parts[0])) {
    locale = parts[0];
    i = 1;
  }
  if (parts[i + 2]?.toLowerCase() !== "jobs") return null;
  const org = parts[i];
  const orgId = parts[i + 1];
  const jobId = parts[i + 3];
  if (!org || !orgId || !jobId) return null;
  return { locale, org, orgId, jobId, tail: parts.slice(i + 4) };
}

export function isDayforceJobUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!/^jobs\.dayforcehcm\.com$/i.test(parsed.hostname)) return false;
    return parseDayforceJobPath(parsed.pathname) != null;
  } catch {
    return /jobs\.dayforcehcm\.com\/(?:[a-z]{2}-[A-Za-z]{2}\/)?[^/]+\/[^/]+\/jobs\/[^/?#]+/i.test(
      url
    );
  }
}

/** Ensure `…/jobs/[id]/apply` (preserves locale + query). */
export function buildApplyUrl(url: string = location.href): string | null {
  try {
    const u = new URL(url);
    const parsed = parseDayforceJobPath(u.pathname);
    if (!parsed) return null;

    const base = parsed.locale
      ? `/${parsed.locale}/${parsed.org}/${parsed.orgId}/jobs/${parsed.jobId}`
      : `/${parsed.org}/${parsed.orgId}/jobs/${parsed.jobId}`;

    const hasApply = parsed.tail[0]?.toLowerCase() === "apply";
    u.pathname = hasApply ? `${base}/apply${parsed.tail.length > 1 ? `/${parsed.tail.slice(1).join("/")}` : ""}` : `${base}/apply`;
    return u.href;
  } catch {
    return null;
  }
}

/** Manual application URL without locale (Dayforce flow-selection fallback). */
export function buildManualApplicationUrl(url: string = location.href): string | null {
  try {
    const u = new URL(url);
    const parsed = parseDayforceJobPath(u.pathname);
    if (!parsed) return null;
    u.pathname = `/${parsed.org}/${parsed.orgId}/jobs/${parsed.jobId}/apply/manualApplication`;
    u.search = "applicationSource=Manual";
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

export function ensureApplyPath(): boolean {
  const applyUrl = buildApplyUrl();
  if (!applyUrl || applyUrl === location.href) return false;
  const current = parseDayforceJobPath();
  if (current?.tail[0]?.toLowerCase() === "apply") return false;
  location.assign(applyUrl);
  return true;
}

// --- Closed / success / unreachable ----------------------------------------

/**
 * Next.js `_error` / 500 on a job apply URL. Dayforce serves this for dead or
 * unloadable postings ("Application error: a client-side exception…").
 */
export function isApplicationErrorPage(): boolean {
  const text = bodyText();
  if (/application error:\s*a client-side exception has occurred/i.test(text)) return true;

  const raw = document.getElementById("__NEXT_DATA__")?.textContent;
  if (!raw) return false;
  try {
    const data = JSON.parse(raw) as {
      page?: string;
      err?: { statusCode?: number; message?: string };
    };
    const status = data.err?.statusCode;
    if (status === 404) return true;
    if (data.page === "/_error" && (status === 500 || /internal server error/i.test(data.err?.message ?? ""))) {
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function isClosedPage(): boolean {
  if (byTestId("job-posting-deleted-indicator") != null) return true;
  if (isApplicationErrorPage()) return true;

  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this job posting is no longer available/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text) ||
    /page (was )?not found/i.test(text)
  );
}

export function isAlreadyAppliedPage(): boolean {
  if (byTestId("job-detail-not-applied")) return false;
  if (isSuccessUrl()) return false;
  const text = bodyText();
  return (
    /already applied/i.test(text) ||
    byTestId("job-detail-applied") != null ||
    /you have already submitted an application/i.test(text)
  );
}

/** `/…/jobs/[id]/apply/success` confirmation URL. */
export function isSuccessUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    const parts = parseDayforceJobPath(parsed.pathname);
    if (!parts) return false;
    return (
      parts.tail[0]?.toLowerCase() === "apply" && parts.tail[1]?.toLowerCase() === "success"
    );
  } catch {
    return /\/jobs\/[^/?#]+\/apply\/success(?:\/|\?|#|$)/i.test(url);
  }
}

export function hasApplySuccess(): boolean {
  if (isSuccessUrl()) return true;
  if (
    byTestId("success-dayforce-jobs") != null ||
    byTestId("application-successfullsubmission-message-with-confirmation-number") != null
  ) {
    return true;
  }

  if (isClosedPage()) return false;
  if (isCandidateInfoPage()) return false;
  if (isQuestionnairePage()) return false;
  if (isSubmitPage()) return false;
  if (isFlowSelectionPage()) return false;
  if (isJobDescriptionPage()) return false;

  const text = bodyText();
  return (
    /congratulations,?\s+your application has been submitted/i.test(text) ||
    /thank you for (your )?application/i.test(text) ||
    /application (has been )?submitted/i.test(text) ||
    /successfully applied/i.test(text)
  );
}

export function isSuccessPage(): boolean {
  return hasApplySuccess() || isAlreadyAppliedPage();
}

// --- Description -----------------------------------------------------------

export function isJobDescriptionPage(): boolean {
  return byTestId("job-detail-not-applied") != null || findDescriptionApplyButton() != null;
}

export function findDescriptionApplyButton(): HTMLButtonElement | null {
  const inNotApplied = byTestId("job-detail-not-applied")?.querySelector<HTMLButtonElement>(
    'button[test-id="apply-button"]'
  );
  if (inNotApplied && !inNotApplied.disabled) return inNotApplied;

  const btn = byTestId<HTMLButtonElement>("apply-button");
  if (btn && !btn.disabled) return btn;
  return null;
}

export function clickDescriptionApply(): boolean {
  const btn = findDescriptionApplyButton();
  if (!btn) return false;
  btn.click();
  return true;
}

// --- Flow selection --------------------------------------------------------

export function isFlowSelectionPage(): boolean {
  return byTestId("flow-selection-page") != null;
}

export function findApplyWithoutAccountButton(): HTMLButtonElement | null {
  const btn = byTestId<HTMLButtonElement>("apply-without-account");
  if (!btn || btn.disabled) return null;
  return btn;
}

export function clickApplyWithoutAccount(): boolean {
  const btn = findApplyWithoutAccountButton();
  if (!btn) return false;
  btn.click();
  return true;
}

export function goToManualApplication(): boolean {
  const url = buildManualApplicationUrl();
  if (!url || url === location.href) return false;
  location.assign(url);
  return true;
}

// --- SMS consent -----------------------------------------------------------

export function isSmsConsentDialogOpen(): boolean {
  return (
    byTestId("sms-consent-dialog") != null ||
    document.querySelector('[role="dialog"][aria-describedby="sms-consent-dialog"]') != null
  );
}

export function findSmsConsentSaveButton(): HTMLButtonElement | null {
  const btn = byTestId<HTMLButtonElement>("sms-consent-dialog-save-button");
  if (!btn || btn.disabled) return null;
  return btn;
}

export function clickSmsConsentSave(): boolean {
  const btn = findSmsConsentSaveButton();
  if (!btn) return false;
  btn.click();
  return true;
}

// --- Privacy Policy modal --------------------------------------------------

export function isPrivacyPolicyDialogOpen(): boolean {
  return (
    byTestId("client-privacy-policy-modal-title") != null ||
    byTestId("client-privacy-policy-modal-agree-checkbox") != null ||
    byTestId("client-privacy-policy-modal-save-button") != null
  );
}

export function findPrivacyPolicyAgreeCheckbox(): HTMLInputElement | null {
  return byTestId<HTMLInputElement>("client-privacy-policy-modal-agree-checkbox");
}

export function isPrivacyPolicyAgreed(): boolean {
  return findPrivacyPolicyAgreeCheckbox()?.checked === true;
}

/** Check "I agree to the Privacy Statement". */
export function fillPrivacyPolicyAgree(): boolean {
  const input = findPrivacyPolicyAgreeCheckbox();
  if (!input) return false;
  if (input.checked) return true;

  const clickTarget = input.closest("label") ?? input;
  clickTarget.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
  );
  for (const type of ["mousedown", "mouseup", "click"] as const) {
    clickTarget.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  }
  if (!input.checked) input.click();
  return input.checked;
}

export function findPrivacyPolicySaveButton(): HTMLButtonElement | null {
  return byTestId<HTMLButtonElement>("client-privacy-policy-modal-save-button");
}

export function isPrivacyPolicySaveEnabled(): boolean {
  const btn = findPrivacyPolicySaveButton();
  return btn != null && !btn.disabled;
}

export function clickPrivacyPolicySave(): boolean {
  const btn = findPrivacyPolicySaveButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

// --- reCAPTCHA challenge ---------------------------------------------------

/** Challenge iframe shown when Google reCAPTCHA requires interactive verification. */
export function findRecaptchaChallengeIframe(): HTMLIFrameElement | null {
  return document.querySelector<HTMLIFrameElement>(
    'iframe[title="recaptcha challenge expires in two minutes"], iframe[title*="recaptcha challenge" i]'
  );
}

/**
 * Outer wrapper around the challenge iframe whose inline `visibility` toggles
 * the modal (see Dayforce bframe overlay).
 */
export function findRecaptchaChallengeVisibilityRoot(): HTMLElement | null {
  const iframe = findRecaptchaChallengeIframe();
  if (!iframe) return null;

  let el: HTMLElement | null = iframe.parentElement;
  while (el) {
    if (el.style && el.style.visibility) return el;
    el = el.parentElement;
  }
  // Fallback: immediate parent of the iframe.
  return iframe.parentElement;
}

/** True when the reCAPTCHA challenge overlay is showing (`visibility: visible`). */
export function isRecaptchaChallengeVisible(): boolean {
  const root = findRecaptchaChallengeVisibilityRoot();
  if (!root) return false;

  const inline = (root.style.visibility ?? "").trim().toLowerCase();
  if (inline === "hidden") return false;
  if (inline === "visible") return true;

  // No explicit inline visibility — treat as visible only if the iframe is in the DOM
  // and computed style is visible.
  const computed = window.getComputedStyle(root);
  return computed.visibility !== "hidden" && computed.display !== "none" && computed.opacity !== "0";
}

// --- Candidate info form ---------------------------------------------------

function hasSuccessMarkers(): boolean {
  return (
    isSuccessUrl() ||
    byTestId("success-dayforce-jobs") != null ||
    byTestId("application-successfullsubmission-message-with-confirmation-number") != null
  );
}

/** True when the application has moved past Candidate Info. */
export function hasAdvancedPastCandidateInfo(): boolean {
  return (
    hasSuccessMarkers() ||
    isClosedPage() ||
    isQuestionnairePage() ||
    isSubmitPage()
  );
}

export function isCandidateInfoPage(): boolean {
  if (hasSuccessMarkers() || isClosedPage()) return false;
  if (isSubmitPage()) return false;
  if (isQuestionnairePage()) return false;
  // Prefer concrete form markers — the steps indicator can lag during SPA transitions.
  if (byTestId("application-step-candidateinfo")) return true;
  if (byTestId("personal-information")) return true;
  if (byTestId("resume-upload-section") && byTestId("manual-application-dayforce-jobs")) {
    return true;
  }
  return false;
}

export function isQuestionnairePage(): boolean {
  if (hasSuccessMarkers() || isClosedPage()) return false;
  if (isSubmitPage()) return false;
  if (byTestId("application-step-questionnaire")) return true;
  if (byTestId("questionnaire-progress")) return true;
  const step = byTestId("application-progress-step-Questionnaire");
  return step?.classList.contains("ant-steps-item-active") === true;
}

/** True when the application has moved past Questionnaire. */
export function hasAdvancedPastQuestionnaire(): boolean {
  return hasSuccessMarkers() || isClosedPage() || isSubmitPage();
}

export function isSubmitPage(): boolean {
  if (hasSuccessMarkers() || isClosedPage()) return false;
  if (byTestId("application-step-submit")) return true;
  if (byTestId("user-acknowledged-checkbox") != null) return true;
  const step = byTestId("application-progress-step-Submit");
  return step?.classList.contains("ant-steps-item-active") === true;
}

export function findUserAcknowledgedCheckbox(): HTMLInputElement | null {
  return (
    byTestId<HTMLInputElement>("user-acknowledged-checkbox") ??
    document.querySelector<HTMLInputElement>("#jobPostingApplication_userAcknowledged")
  );
}

export function isUserAcknowledged(): boolean {
  return findUserAcknowledgedCheckbox()?.checked === true;
}

/** Check "I agree to the Candidate Acknowledgement". */
export function fillUserAcknowledged(): boolean {
  const input = findUserAcknowledgedCheckbox();
  if (!input) return false;
  if (input.checked) return true;

  const clickTarget = input.closest("label") ?? input;
  clickTarget.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
  );
  for (const type of ["mousedown", "mouseup", "click"] as const) {
    clickTarget.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  }
  if (!input.checked) input.click();
  return input.checked;
}

export function findApplicationSubmitButton(): HTMLButtonElement | null {
  return byTestId<HTMLButtonElement>("application-submit");
}

export function isApplicationSubmitEnabled(): boolean {
  const btn = findApplicationSubmitButton();
  return btn != null && !btn.disabled;
}

export function clickApplicationSubmit(): boolean {
  const btn = findApplicationSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

export function getQuestionnaireRoot(): HTMLElement | null {
  return (
    byTestId<HTMLElement>("application-step-questionnaire") ??
    document.querySelector<HTMLElement>("#jobPostingApplication")
  );
}

export function questionnaireProgressText(): string {
  return (byTestId("questionnaire-progress")?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Stable id for the current questionnaire sub-page so the runner can detect
 * "Questionnaire N of M" transitions without waiting for the full timeout.
 * e.g. "questionnaire:1of4"
 */
export function questionnaireSceneId(): string {
  const progress = questionnaireProgressText();
  const match = progress.match(/(\d+)\s+of\s+(\d+)/i);
  if (match) return `questionnaire:${match[1]}of${match[2]}`;

  const sectionTitle = (
    byTestId("application-step-questionnaire")?.querySelector(
      "h2.ant-typography, [test-id$='-title']"
    )?.textContent ?? ""
  )
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (sectionTitle) return `questionnaire:${sectionTitle}`;

  return "questionnaire";
}

/** Fixed OFCCP disability self-ID answer. */
export const DAYFORCE_DISABILITY_NO_LABEL =
  "No, I do not have a disability and have not had one in the past";

export function hasDisabilityQuestionnaireForm(): boolean {
  return byTestId("disability-questionnaire-form") != null;
}

export function disabilityOptionsGroup(): HTMLElement | null {
  return (
    byTestId<HTMLElement>("disability-questionnaire-form-options-multiCheckbox") ??
    byTestId("disability-questionnaire-form-options")?.querySelector<HTMLElement>(
      ".ant-checkbox-group, [test-id$='-multiCheckbox']"
    ) ??
    null
  );
}

function disabilityOptionInputs(): HTMLInputElement[] {
  const group = disabilityOptionsGroup();
  if (!group) return [];
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
}

/** True when the preferred "No disability" option is checked. */
export function disabilityNoOptionSelected(): boolean {
  if (!hasDisabilityQuestionnaireForm()) return true;
  const inputs = disabilityOptionInputs();
  if (inputs.length === 0) return false;
  return inputs.some(
    (input) =>
      input.checked &&
      normalizeChoice(radioOptionLabel(input)) === normalizeChoice(DAYFORCE_DISABILITY_NO_LABEL)
  );
}

/** Select "No, I do not have a disability…" (exclusive among the three options). */
export function fillDisabilityNoOption(): boolean {
  if (!hasDisabilityQuestionnaireForm()) return true;

  const inputs = disabilityOptionInputs();
  if (inputs.length === 0) return false;

  const target =
    inputs.find(
      (input) =>
        normalizeChoice(radioOptionLabel(input)) === normalizeChoice(DAYFORCE_DISABILITY_NO_LABEL)
    ) ??
    inputs.find((input) => /do not have a disability/i.test(radioOptionLabel(input)));

  if (!target) return false;

  for (const input of inputs) {
    if (input === target) continue;
    if (!input.checked) continue;
    const clickTarget = input.closest("label") ?? input;
    clickTarget.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
    if (input.checked) input.click();
  }

  if (!target.checked) {
    const clickTarget = target.closest("label") ?? target;
    clickTarget.dispatchEvent(
      new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
    );
    for (const type of ["mousedown", "mouseup", "click"] as const) {
      clickTarget.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          buttons: 1,
        })
      );
    }
    if (!target.checked) target.click();
  }

  return disabilityNoOptionSelected();
}

/** Fixed VEVRAA veteran self-ID answer. */
export const DAYFORCE_VETERAN_NOT_PROTECTED_LABEL = "I am not a protected veteran";

export function hasVeteranQuestionnaireForm(): boolean {
  return (
    byTestId("veteran-form-questionnaire-title") != null ||
    document.querySelector(".veteran-form") != null ||
    document.querySelector('input[value="VETERANQUESTIONNAIRE"]') != null
  );
}

export function veteranOptionsGroup(): HTMLElement | null {
  const scope =
    byTestId("application-step-questionnaire") ??
    document.querySelector("#jobPostingApplication") ??
    document;
  return (
    scope.querySelector<HTMLElement>(
      'fieldset .ant-radio-group, [id*="selectedOption"].ant-radio-group, .ant-radio-group'
    ) ?? null
  );
}

function veteranOptionInputs(): HTMLInputElement[] {
  const group = veteranOptionsGroup();
  if (!group) return [];
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
}

function isVeteranNotProtectedLabel(label: string): boolean {
  const n = normalizeChoice(label);
  return (
    n === normalizeChoice(DAYFORCE_VETERAN_NOT_PROTECTED_LABEL) ||
    /not a protected veteran/i.test(label) ||
    /i am not a veteran/i.test(label) ||
    /not a veteran/i.test(label)
  );
}

/** True when "not a protected veteran" (or fallback last option) is selected. */
export function veteranNotProtectedOptionSelected(): boolean {
  if (!hasVeteranQuestionnaireForm()) return true;
  const inputs = veteranOptionInputs();
  if (inputs.length === 0) return false;
  const checked = inputs.find((input) => input.checked);
  if (!checked) return false;
  if (isVeteranNotProtectedLabel(radioOptionLabel(checked))) return true;
  // Fallback target is last option — accept if that was what we selected.
  return checked === inputs[inputs.length - 1];
}

/** Select "I am not a protected veteran", else "not a veteran", else last option. */
export function fillVeteranNotProtectedOption(): boolean {
  if (!hasVeteranQuestionnaireForm()) return true;

  const inputs = veteranOptionInputs();
  if (inputs.length === 0) return false;

  const target =
    inputs.find((input) => isVeteranNotProtectedLabel(radioOptionLabel(input))) ??
    inputs[inputs.length - 1];

  if (!target) return false;
  if (target.checked) return true;

  const clickTarget = target.closest("label") ?? target;
  clickTarget.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
  );
  for (const type of ["mousedown", "mouseup", "click"] as const) {
    clickTarget.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  }
  if (!target.checked) target.click();

  return veteranNotProtectedOptionSelected();
}

/** Equal Employment Opportunity (race / gender) questionnaire. */
export function hasEeoQuestionnaireForm(): boolean {
  return (
    byTestId("equal-employment-opportunity-title") != null ||
    document.querySelector('input[value="EEO_QUESTIONNAIRE"]') != null
  );
}

function eeoEthnicitySelect(): HTMLElement | null {
  return (
    byTestId<HTMLElement>("personal-info-ethnicity-dropdown") ??
    byTestId("personal-info-ethnicity-form-item")?.querySelector<HTMLElement>(".ant-select") ??
    null
  );
}

function eeoGenderSelect(): HTMLElement | null {
  return (
    byTestId<HTMLElement>("personal-info-gender-dropdown") ??
    byTestId("personal-info-gender-form-item")?.querySelector<HTMLElement>(".ant-select") ??
    null
  );
}

async function fillAntSelectByPicker(
  selectRoot: HTMLElement | null,
  pick: (options: string[]) => string
): Promise<boolean> {
  if (!selectRoot || selectIsDisabled(selectRoot)) return false;
  if (selectSelectedLabel(selectRoot)) return true;

  const dropdown = await openAntSelect(selectRoot);
  if (!dropdown) return false;

  let opts = optionElements(dropdown);
  if (opts.length === 0) {
    await sleep(300);
    opts = optionElements(dropdownForSelect(selectRoot) ?? dropdown);
  }
  if (opts.length === 0) {
    document.body.click();
    return false;
  }

  const choice = pick(opts.map(optionLabel));
  const match =
    (choice ? findOption(opts, choice) : null) ?? opts[opts.length - 1] ?? null;
  if (!match) {
    document.body.click();
    return false;
  }

  clickSelectOption(match);
  await sleep(300);
  return selectSelectedLabel(selectRoot).length > 0;
}

/** Race → White (else last); Gender → Male/Man (else last). */
export async function fillEeoQuestionnaire(): Promise<boolean> {
  if (!hasEeoQuestionnaireForm()) return true;

  const raceOk = await fillAntSelectByPicker(eeoEthnicitySelect(), pickRaceOption);
  const genderOk = await fillAntSelectByPicker(eeoGenderSelect(), pickGenderOption);
  return raceOk && genderOk;
}

export function eeoQuestionnaireComplete(): boolean {
  if (!hasEeoQuestionnaireForm()) return true;
  const ethnicity = eeoEthnicitySelect();
  const gender = eeoGenderSelect();
  if (!ethnicity || !gender) return false;
  return selectSelectedLabel(ethnicity).length > 0 && selectSelectedLabel(gender).length > 0;
}

export type DayforceQuestionControl = "radio" | "checkbox" | "text" | "textarea" | "select";

export interface DayforceQuestion {
  id: string;
  label: string;
  element: HTMLElement;
  control: DayforceQuestionControl;
  required: boolean;
}

function cleanQuestionLabel(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function questionLabel(item: Element): string {
  const fromSanitized = item.querySelector(
    ".ant-form-item-label .sanitized-html, legend .sanitized-html"
  );
  if (fromSanitized) return cleanQuestionLabel(fromSanitized.textContent ?? "");

  const label = item.querySelector<HTMLLabelElement>(".ant-form-item-label label, legend");
  return cleanQuestionLabel(label?.getAttribute("title") ?? label?.textContent ?? "");
}

function isFollowupHost(el: Element): boolean {
  if (el.matches('[test-id*="followup" i], [test-id*="Followup"]')) return true;
  if (el.querySelector('[test-id*="followup" i], [test-id*="Followup"]')) return true;
  if (el.querySelector('[id*="answerFollowup"], [id*="AnswerFollowup"]')) return true;
  return false;
}

/** Conditional follow-up form items that appear after a parent answer (e.g. Yes → comments). */
function followupRoots(item: Element): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const roots: HTMLElement[] = [];

  const candidates = Array.from(
    item.querySelectorAll<HTMLElement>(
      '[test-id*="followup" i], [test-id*="Followup"], [id*="answerFollowup"], [id*="AnswerFollowup"]'
    )
  );

  for (const el of candidates) {
    const root =
      el.closest<HTMLElement>(".ant-form-item") ??
      (el.matches("input, textarea") ? el.parentElement : el);
    if (!root || seen.has(root) || !isFollowupHost(root)) continue;
    seen.add(root);
    roots.push(root);
  }

  return roots;
}

function primaryQuestionRoot(item: HTMLElement, followups: HTMLElement[]): HTMLElement {
  const fieldset = item.querySelector<HTMLElement>("fieldset");
  if (fieldset) return fieldset;

  const followupSet = new Set(followups);
  const formItems = Array.from(item.querySelectorAll<HTMLElement>(".ant-form-item"));
  const primary = formItems.find((fi) => !followupSet.has(fi) && !isFollowupHost(fi));
  return primary ?? item;
}

function questionIdFromItem(item: Element, primaryRoot: Element, index: number): string {
  const hidden = item.querySelector<HTMLInputElement>(
    'input[type="hidden"][id*="_questionId"], input[type="hidden"][id*="questionId"]'
  );
  const value = (hidden?.value ?? "").trim();
  if (value) return `q-${value}`;

  const group = primaryRoot.querySelector<HTMLElement>(
    ".ant-radio-group, .ant-checkbox-group, .ant-select, textarea, input[type='text']"
  );
  const fromId = group?.id?.trim();
  if (fromId) return fromId;

  const label = questionLabel(primaryRoot)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return label ? `q-${label}` : `q-idx-${index}`;
}

function followupQuestionId(root: Element, parentId: string, index: number): string {
  const testId =
    root.getAttribute("test-id") ??
    root.querySelector("[test-id]")?.getAttribute("test-id") ??
    "";
  const fromTestId = testId.match(/followup-(\d+)-(\d+)/i);
  if (fromTestId) return `q-${fromTestId[1]}-followup-${fromTestId[2]}`;

  const input = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    '[id*="answerFollowup"], [id*="AnswerFollowup"], textarea, input[type="text"]'
  );
  if (input?.id?.trim()) return input.id.trim();

  return `${parentId}-followup-${index}`;
}

function detectQuestionControl(item: Element): DayforceQuestionControl {
  if (item.querySelector(".ant-radio-group, input[type='radio']")) return "radio";
  if (item.querySelector(".ant-checkbox-group, input[type='checkbox']")) return "checkbox";
  if (item.querySelector(".ant-select")) return "select";
  if (item.querySelector("textarea")) return "textarea";
  return "text";
}

function questionIsRequired(item: Element): boolean {
  if (item.querySelector(".ant-form-item-required, label.ant-form-item-required")) return true;
  if (item.querySelector('[aria-required="true"]')) return true;

  const requiredInput = item.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input[required], textarea[required], select[required]"
  );
  if (requiredInput) return true;

  // Red asterisk / required marker in the question label area.
  const labelHost = item.querySelector(".ant-form-item-label, legend");
  if (labelHost) {
    if (labelHost.querySelector(".text-red-500, .ant-form-item-required")) return true;
    if (/\*/.test(labelHost.textContent ?? "")) return true;
  }

  // Explicit optional: all controls aria-required="false" and no required markers.
  const ariaControls = Array.from(
    item.querySelectorAll<HTMLElement>("[aria-required]")
  );
  if (
    ariaControls.length > 0 &&
    ariaControls.every((el) => el.getAttribute("aria-required") === "false")
  ) {
    return false;
  }

  return false;
}

export function questionnaireQuestions(root: ParentNode = document): DayforceQuestion[] {
  const scope = byTestId("application-step-questionnaire") ?? root;
  const items = Array.from(scope.querySelectorAll<HTMLElement>('li[test-id="question-item"]'));
  const questions: DayforceQuestion[] = [];

  items.forEach((item, index) => {
    const followups = followupRoots(item);
    const primaryRoot = primaryQuestionRoot(item, followups);
    const label = questionLabel(primaryRoot);
    if (!label) return;

    const parentId = questionIdFromItem(item, primaryRoot, index);
    questions.push({
      id: parentId,
      label,
      element: primaryRoot,
      control: detectQuestionControl(primaryRoot),
      required: questionIsRequired(primaryRoot),
    });

    followups.forEach((followup, followupIndex) => {
      const followLabel = questionLabel(followup);
      if (!followLabel) return;
      questions.push({
        id: followupQuestionId(followup, parentId, followupIndex),
        // Keep parent context so ChatGPT can answer generic "Additional Comments" prompts.
        label: `${label} — ${followLabel}`,
        element: followup,
        control: detectQuestionControl(followup),
        required: questionIsRequired(followup),
      });
    });
  });

  return questions;
}

function radioOptionLabel(input: HTMLInputElement): string {
  const wrapper = input.closest("label");
  if (wrapper) {
    const clone = wrapper.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input, .ant-radio, .ant-checkbox").forEach((el) => el.remove());
    const text = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return (input.value ?? "").trim();
}

export function extractRadioOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map(radioOptionLabel)
    .filter(Boolean);
}

export function extractCheckboxOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map(radioOptionLabel)
    .filter(Boolean);
}

export function questionHasValue(question: DayforceQuestion): boolean {
  const el = question.element;
  switch (question.control) {
    case "radio":
      return el.querySelector<HTMLInputElement>('input[type="radio"]:checked') != null;
    case "checkbox":
      return el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').length > 0;
    case "select": {
      const select = el.querySelector(".ant-select");
      const item = select?.querySelector<HTMLElement>(".ant-select-selection-item");
      return (item?.getAttribute("title") ?? item?.textContent ?? "").trim().length > 0;
    }
    case "textarea": {
      const ta = el.querySelector<HTMLTextAreaElement>("textarea");
      return (ta?.value ?? "").trim().length > 0;
    }
    default: {
      const input = el.querySelector<HTMLInputElement>(
        'input[type="text"], input:not([type]), input[type="email"], input[type="tel"], input[type="number"]'
      );
      return (input?.value ?? "").trim().length > 0;
    }
  }
}

export function fillQuestionRadio(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (container.querySelector<HTMLInputElement>('input[type="radio"]:checked')) {
    const checked = container.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    if (checked && normalizeChoice(radioOptionLabel(checked)) === normalizeChoice(value)) {
      return true;
    }
  }

  const wanted = normalizeChoice(value);
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(radioOptionLabel(input)) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(radioOptionLabel(input));
      return label.includes(wanted) || wanted.includes(label);
    });

  if (!match) return false;

  const clickTarget = match.closest("label") ?? match;
  clickTarget.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
  );
  for (const type of ["mousedown", "mouseup", "click"] as const) {
    clickTarget.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  }
  if (!match.checked) match.click();
  return match.checked;
}

export function fillQuestionCheckbox(container: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map((s) => s.trim())
    .filter(Boolean)
    .map(normalizeChoice);
  if (wanted.length === 0) return false;

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(radioOptionLabel(input)) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(radioOptionLabel(input));
        return label.includes(choice) || choice.includes(label);
      });
    if (!match) continue;
    if (!match.checked) {
      const clickTarget = match.closest("label") ?? match;
      clickTarget.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          view: window,
          buttons: 1,
        })
      );
      if (!match.checked) match.click();
    }
  }

  return wanted.every((choice) =>
    inputs.some(
      (input) => input.checked && normalizeChoice(radioOptionLabel(input)).includes(choice)
    )
  );
}

export function fillQuestionText(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  const input =
    container.querySelector<HTMLTextAreaElement>("textarea") ??
    container.querySelector<HTMLInputElement>(
      'input[type="text"], input:not([type]), input[type="email"], input[type="tel"], input[type="number"]'
    );
  if (!input || input.disabled) return false;
  setNativeValue(input, value.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return (input.value ?? "").trim().length > 0;
}

export async function fillQuestionSelect(container: Element, value: string): Promise<boolean> {
  if (!value.trim()) return false;
  const select = container.querySelector<HTMLElement>(".ant-select");
  if (!select) return false;
  return fillAntSelect(select, value, { search: value });
}

/** Open an ant-select questionnaire dropdown and return option labels. */
export async function extractQuestionSelectOptions(container: Element): Promise<string[]> {
  const select = container.querySelector<HTMLElement>(".ant-select");
  if (!select || selectIsDisabled(select)) return [];

  // Ensure no other questionnaire select is still open (would leak its options).
  await closeOpenAntSelects(select);

  const dropdown = await openAntSelect(select);
  if (!dropdown) return [];

  // Re-resolve via aria-controls so we never read another select's menu.
  const owned = dropdownOwnedBySelect(select) ?? dropdown;
  let opts = optionElements(owned);
  if (opts.length === 0) {
    await sleep(300);
    opts = optionElements(dropdownOwnedBySelect(select) ?? owned);
  }

  const labels = opts.map(optionLabel).filter(Boolean);

  await closeOpenAntSelects(select);
  return labels;
}

async function closeOpenAntSelects(prefer?: HTMLElement | null): Promise<void> {
  const openRoots = Array.from(document.querySelectorAll<HTMLElement>(".ant-select-open"));
  const targets = prefer ? [prefer, ...openRoots.filter((el) => el !== prefer)] : openRoots;

  for (const root of targets) {
    if (!root.classList.contains("ant-select-open")) continue;
    const input = selectComboboxInput(root);
    if (input) dispatchMouseSequence(input);
    else {
      const selector = root.querySelector<HTMLElement>(".ant-select-selector") ?? root;
      dispatchMouseSequence(selector);
    }
  }

  if (targets.length === 0) document.body.click();

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (!document.querySelector(".ant-select-open")) break;
    document.body.click();
    await sleep(80);
  }
  await sleep(120);
}

export function getCandidateInfoRoot(): HTMLElement | null {
  return (
    byTestId<HTMLElement>("application-step-candidateinfo") ??
    byTestId<HTMLElement>("manual-application-dayforce-jobs") ??
    document.querySelector<HTMLElement>("#jobPostingApplication")
  );
}

function formItemForControl(el: Element | null): HTMLElement | null {
  return el?.closest<HTMLElement>(".ant-form-item") ?? null;
}

function controlIsRequired(el: Element | null): boolean {
  if (!el) return false;
  if (el.getAttribute("aria-required") === "true") return true;
  if (el instanceof HTMLInputElement && el.required) return true;

  const item = formItemForControl(el);
  if (!item) return false;
  if (item.querySelector(".ant-form-item-required, label.ant-form-item-required")) return true;
  if (item.querySelector('label[class*="ant-form-item-required"]')) return true;
  return false;
}

function textInputByField(id: DayforceFieldId): HTMLInputElement | null {
  const testId = DAYFORCE_TEXT_TEST_IDS[id];
  if (testId) {
    const byId = byTestId<HTMLInputElement>(testId);
    if (byId) return byId;
  }
  const inputId = DAYFORCE_INPUT_IDS[id];
  if (inputId) {
    return document.getElementById(inputId) as HTMLInputElement | null;
  }
  return null;
}

function selectRootByField(id: DayforceFieldId): HTMLElement | null {
  const testId = DAYFORCE_SELECT_TEST_IDS[id];
  if (testId) {
    const el = byTestId<HTMLElement>(testId);
    if (el) return el.classList.contains("ant-select") ? el : el.querySelector(".ant-select");
  }

  const inputId = DAYFORCE_INPUT_IDS[id];
  if (inputId) {
    const input = document.getElementById(inputId);
    return input?.closest<HTMLElement>(".ant-select") ?? null;
  }

  if (id === DAYFORCE_FIELDS.country) {
    return (
      byTestId("country-selector")?.querySelector<HTMLElement>(".ant-select") ?? null
    );
  }
  if (id === DAYFORCE_FIELDS.state) {
    return (
      byTestId("state-province-selector")?.querySelector<HTMLElement>(".ant-select") ?? null
    );
  }
  return null;
}

function selectSelectedLabel(selectRoot: Element | null): string {
  if (!selectRoot) return "";
  const item = selectRoot.querySelector<HTMLElement>(".ant-select-selection-item");
  return (item?.getAttribute("title") ?? item?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function selectIsDisabled(selectRoot: Element | null): boolean {
  return selectRoot?.classList.contains("ant-select-disabled") === true;
}

function isDropdownVisible(dropdown: Element | null): dropdown is HTMLElement {
  return (
    dropdown instanceof HTMLElement && !dropdown.classList.contains("ant-select-dropdown-hidden")
  );
}

function dropdownByClassFragment(classFragment: string): HTMLElement | null {
  if (!classFragment) return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(".ant-select-dropdown"));
  return (
    all.find(
      (el) =>
        el.className.includes(classFragment) && !el.classList.contains("ant-select-dropdown-hidden")
    ) ?? null
  );
}

function selectComboboxInput(selectRoot: Element): HTMLInputElement | null {
  return selectRoot.querySelector<HTMLInputElement>(
    "input.ant-select-selection-search-input, input[role='combobox']"
  );
}

function comboboxInputByField(id: DayforceFieldId): HTMLInputElement | null {
  const comboboxId = DAYFORCE_COMBOBOX_IDS[id];
  if (comboboxId) {
    const byId = document.getElementById(comboboxId);
    if (byId instanceof HTMLInputElement) return byId;
  }
  const root = selectRootByField(id);
  return root ? selectComboboxInput(root) : null;
}

function dropdownOwnedBySelect(selectRoot: Element): HTMLElement | null {
  const input = selectComboboxInput(selectRoot);
  const listId = input?.getAttribute("aria-controls") ?? input?.getAttribute("aria-owns");
  if (!listId) return null;
  const list = document.getElementById(listId);
  return list?.closest<HTMLElement>(".ant-select-dropdown") ?? null;
}

function dropdownForSelect(
  selectRoot: Element,
  dropdownClass?: string
): HTMLElement | null {
  if (dropdownClass) {
    const byClass = dropdownByClassFragment(dropdownClass);
    if (byClass) return byClass;
  }

  // Only return THIS select's dropdown — never another open menu's options.
  const owned = dropdownOwnedBySelect(selectRoot);
  if (isDropdownVisible(owned)) return owned;
  if (owned && selectRoot.classList.contains("ant-select-open")) return owned;
  return null;
}

function optionElements(dropdown: Element): HTMLElement[] {
  return Array.from(
    dropdown.querySelectorAll<HTMLElement>('.ant-select-item-option[role="option"], [role="option"]')
  );
}

function optionLabel(option: Element): string {
  return (
    option.getAttribute("title") ??
    option.querySelector(".ant-select-item-option-content")?.textContent ??
    option.textContent ??
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
}

function findOption(
  options: HTMLElement[],
  wanted: string,
  fallbacks: string[] = []
): HTMLElement | null {
  const targets = [wanted, ...fallbacks].map((t) => t.trim()).filter(Boolean);
  for (const target of targets) {
    const exact = options.find((o) => normalizeChoice(optionLabel(o)) === normalizeChoice(target));
    if (exact) return exact;
  }
  for (const target of targets) {
    const partial = options.find((o) => {
      const label = normalizeChoice(optionLabel(o));
      const want = normalizeChoice(target);
      // Avoid loose includes (e.g. "Email" inside unrelated labels).
      return label === want || label.startsWith(`${want} `) || label.endsWith(` ${want}`);
    });
    if (partial) return partial;
  }
  return null;
}

function labelMatchesAny(label: string, candidates: readonly string[]): boolean {
  return candidates.some((c) => normalizeChoice(label) === normalizeChoice(c));
}

/** Ant Design Select opens / selects on real mouse events. */
function dispatchMouseSequence(el: Element): void {
  el.dispatchEvent(
    new MouseEvent("mouseenter", { bubbles: true, cancelable: true, view: window })
  );
  for (const type of ["mousedown", "mouseup", "click"] as const) {
    el.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  }
}

async function openAntSelect(
  selectRoot: HTMLElement,
  dropdownClass?: string
): Promise<HTMLElement | null> {
  if (selectIsDisabled(selectRoot)) return null;

  // Only reuse a dropdown that belongs to THIS select (or the known class fragment).
  if (dropdownClass) {
    const byClass = dropdownByClassFragment(dropdownClass);
    if (byClass) return byClass;
  } else {
    const owned = dropdownOwnedBySelect(selectRoot);
    if (isDropdownVisible(owned)) return owned;
  }

  const input = selectComboboxInput(selectRoot);
  if (input) {
    dispatchMouseSequence(input);
  } else {
    const selector =
      selectRoot.querySelector<HTMLElement>(".ant-select-selector") ?? selectRoot;
    dispatchMouseSequence(selector);
  }
  await sleep(250);

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (dropdownClass) {
      const byClass = dropdownByClassFragment(dropdownClass);
      if (byClass) return byClass;
    }
    const owned = dropdownOwnedBySelect(selectRoot);
    if (isDropdownVisible(owned)) return owned;
    if (owned && selectRoot.classList.contains("ant-select-open")) return owned;
    await sleep(100);
  }
  return null;
}

async function typeSelectSearch(selectRoot: Element, query: string): Promise<void> {
  const input = selectComboboxInput(selectRoot);
  if (!input || input.readOnly) return;
  input.focus();
  setNativeValue(input, query);
  await sleep(300);
}

function clickSelectOption(option: HTMLElement): void {
  const target =
    option.querySelector<HTMLElement>(".ant-select-item-option-content") ?? option;
  dispatchMouseSequence(target);
}

async function fillAntSelect(
  selectRoot: HTMLElement | null,
  wanted: string,
  options?: {
    search?: string;
    fallbacks?: string[];
    allowLast?: boolean;
    dropdownClass?: string;
  }
): Promise<boolean> {
  if (!selectRoot || !wanted.trim()) return false;
  if (selectIsDisabled(selectRoot)) return false;

  const accepted = [wanted, ...(options?.fallbacks ?? [])];
  const current = selectSelectedLabel(selectRoot);
  if (labelMatchesAny(current, accepted)) return true;

  const dropdown = await openAntSelect(selectRoot, options?.dropdownClass);
  if (!dropdown) return false;

  const search = options?.search ?? wanted;
  await typeSelectSearch(selectRoot, search);

  const liveDropdown =
    dropdownForSelect(selectRoot, options?.dropdownClass) ?? dropdown;

  let opts = optionElements(liveDropdown);
  if (opts.length === 0) {
    await sleep(300);
    opts = optionElements(liveDropdown);
  }

  let match = findOption(opts, wanted, options?.fallbacks ?? []);
  if (!match && options?.allowLast && opts.length > 0) {
    match = opts[opts.length - 1] ?? null;
  }
  if (!match) {
    document.body.click();
    return false;
  }

  clickSelectOption(match);
  await sleep(300);

  const selected = selectSelectedLabel(selectRoot);
  return (
    labelMatchesAny(selected, accepted) ||
    (options?.allowLast === true && selected.length > 0)
  );
}

async function fillPreferredContactMethod(): Promise<boolean> {
  const select = selectRootByField(DAYFORCE_FIELDS.preferredContactMethod);
  if (!select) return true;

  if (
    normalizeChoice(selectSelectedLabel(select)) ===
    normalizeChoice(DAYFORCE_PREFERRED_CONTACT)
  ) {
    return true;
  }

  const input =
    comboboxInputByField(DAYFORCE_FIELDS.preferredContactMethod) ??
    selectComboboxInput(select);
  if (!input) return false;

  dispatchMouseSequence(input);
  await sleep(250);

  const dropdownClass =
    DAYFORCE_DROPDOWN_CLASSES[DAYFORCE_FIELDS.preferredContactMethod] ?? "";
  const deadline = Date.now() + 4000;
  let dropdown: HTMLElement | null = null;
  while (Date.now() < deadline) {
    dropdown =
      dropdownByClassFragment(dropdownClass) ?? dropdownForSelect(select, dropdownClass);
    if (dropdown && optionElements(dropdown).length > 0) break;
    dropdown = null;
    await sleep(100);
  }
  if (!dropdown) return false;

  const opts = optionElements(dropdown);
  const match =
    opts.find((o) => normalizeChoice(optionLabel(o)) === "email") ??
    findOption(opts, DAYFORCE_PREFERRED_CONTACT);
  if (!match) {
    document.body.click();
    return false;
  }

  clickSelectOption(match);
  await sleep(300);
  return (
    normalizeChoice(selectSelectedLabel(select)) ===
    normalizeChoice(DAYFORCE_PREFERRED_CONTACT)
  );
}

async function fillCandidateSource(): Promise<boolean> {
  const select = selectRootByField(DAYFORCE_FIELDS.candidateSource);
  if (!select) return true;

  const current = selectSelectedLabel(select);
  if (labelMatchesAny(current, DAYFORCE_CANDIDATE_SOURCE_PREFERENCES)) {
    return true;
  }

  const input =
    comboboxInputByField(DAYFORCE_FIELDS.candidateSource) ?? selectComboboxInput(select);
  if (!input) return false;

  dispatchMouseSequence(input);
  await sleep(250);

  const dropdownClass = DAYFORCE_DROPDOWN_CLASSES[DAYFORCE_FIELDS.candidateSource] ?? "";
  const deadline = Date.now() + 4000;
  let dropdown: HTMLElement | null = null;
  while (Date.now() < deadline) {
    dropdown =
      dropdownByClassFragment(dropdownClass) ?? dropdownForSelect(select, dropdownClass);
    if (dropdown && optionElements(dropdown).length > 0) break;
    dropdown = null;
    await sleep(100);
  }
  if (!dropdown) return false;

  const opts = optionElements(dropdown);
  let match: HTMLElement | null = null;
  for (const pref of DAYFORCE_CANDIDATE_SOURCE_PREFERENCES) {
    match = findOption(opts, pref);
    if (match) break;
  }
  if (!match && opts.length > 0) match = opts[opts.length - 1] ?? null;
  if (!match) {
    document.body.click();
    return false;
  }

  clickSelectOption(match);
  await sleep(300);

  const selected = selectSelectedLabel(select);
  return (
    labelMatchesAny(selected, DAYFORCE_CANDIDATE_SOURCE_PREFERENCES) || selected.length > 0
  );
}

function textHasValue(id: DayforceFieldId): boolean {
  const input = textInputByField(id);
  return (input?.value ?? "").trim().length > 0;
}

function fillTextField(id: DayforceFieldId, value: string): boolean {
  if (!value.trim()) return false;
  const input = textInputByField(id);
  if (!input || input.disabled) return false;
  if ((input.value ?? "").trim() === value.trim()) return true;
  setNativeValue(input, value.trim());
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return (input.value ?? "").trim().length > 0;
}

function fieldIsRequired(id: DayforceFieldId): boolean {
  if (id === DAYFORCE_FIELDS.country) {
    const select = selectRootByField(id);
    const input = select?.querySelector("input") ?? textInputByField(id);
    if (controlIsRequired(input) || controlIsRequired(select)) return true;
    // State/Province depends on Country being set first — treat Country as
    // required whenever State is required (even if Country itself is optional).
    if (fieldIsPresent(DAYFORCE_FIELDS.state)) {
      const stateSelect = selectRootByField(DAYFORCE_FIELDS.state);
      const stateInput = stateSelect?.querySelector("input") ?? null;
      return controlIsRequired(stateInput) || controlIsRequired(stateSelect);
    }
    return false;
  }
  if (id === DAYFORCE_FIELDS.state) {
    const select = selectRootByField(id);
    const input = select?.querySelector("input") ?? null;
    return controlIsRequired(input) || controlIsRequired(select);
  }
  if (
    id === DAYFORCE_FIELDS.preferredContactMethod ||
    id === DAYFORCE_FIELDS.candidateSource
  ) {
    const select = selectRootByField(id);
    return controlIsRequired(select?.querySelector("input") ?? select);
  }
  if (id === DAYFORCE_FIELDS.homePhone || id === DAYFORCE_FIELDS.mobilePhone) {
    const input = textInputByField(id);
    return controlIsRequired(input);
  }
  const input = textInputByField(id);
  return controlIsRequired(input);
}

function fieldIsPresent(id: DayforceFieldId): boolean {
  if (
    id === DAYFORCE_FIELDS.country ||
    id === DAYFORCE_FIELDS.state ||
    id === DAYFORCE_FIELDS.preferredContactMethod ||
    id === DAYFORCE_FIELDS.candidateSource
  ) {
    return selectRootByField(id) != null;
  }
  return textInputByField(id) != null;
}

function fieldIsFilled(id: DayforceFieldId): boolean {
  if (id === DAYFORCE_FIELDS.preferredContactMethod) {
    return (
      normalizeChoice(selectSelectedLabel(selectRootByField(id))) ===
      normalizeChoice(DAYFORCE_PREFERRED_CONTACT)
    );
  }
  if (id === DAYFORCE_FIELDS.candidateSource) {
    const selected = selectSelectedLabel(selectRootByField(id));
    // Any non-empty selection is ok once chosen (prefs attempted in fill).
    return selected.length > 0;
  }
  if (
    id === DAYFORCE_FIELDS.country ||
    id === DAYFORCE_FIELDS.state
  ) {
    return selectSelectedLabel(selectRootByField(id)).length > 0;
  }
  return textHasValue(id);
}

// --- Resume / cover letter -------------------------------------------------

function resumeSection(): HTMLElement | null {
  return byTestId<HTMLElement>("resume-upload-section");
}

function coverLetterSection(): HTMLElement | null {
  return byTestId<HTMLElement>("cover-letter-upload-section");
}

function resumeFileInput(): HTMLInputElement | null {
  return (
    document.querySelector<HTMLInputElement>("#jobPostingApplication_files_resume") ??
    resumeSection()?.querySelector<HTMLInputElement>('input[type="file"]') ??
    null
  );
}

function coverLetterFileInput(): HTMLInputElement | null {
  return (
    document.querySelector<HTMLInputElement>("#jobPostingApplication_files_coverLetter") ??
    coverLetterSection()?.querySelector<HTMLInputElement>('input[type="file"]') ??
    null
  );
}

function uploadItemIn(section: Element | null): HTMLElement | null {
  return section?.querySelector<HTMLElement>('[test-id="upload-file-item-test"]') ?? null;
}

export function resumeUploading(): boolean {
  const item = uploadItemIn(resumeSection());
  return item?.querySelector(".ant-upload-list-item-uploading") != null;
}

export function resumeUploadComplete(): boolean {
  const item = uploadItemIn(resumeSection());
  if (item?.querySelector(".ant-upload-list-item-done")) return true;
  const input = resumeFileInput();
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0 && !resumeUploading();
}

export function resumeIsSatisfied(): boolean {
  return resumeUploadComplete();
}

export function isCoverLetterRequired(): boolean {
  const section = coverLetterSection();
  if (!section) return false;
  if (section.querySelector(".ant-form-item-required, label.ant-form-item-required")) return true;
  const input = coverLetterFileInput();
  return controlIsRequired(input);
}

export function coverLetterUploading(): boolean {
  const item = uploadItemIn(coverLetterSection());
  return item?.querySelector(".ant-upload-list-item-uploading") != null;
}

export function coverLetterUploadComplete(): boolean {
  const item = uploadItemIn(coverLetterSection());
  if (item?.querySelector(".ant-upload-list-item-done")) return true;
  const input = coverLetterFileInput();
  return (
    input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0 && !coverLetterUploading()
  );
}

export function coverLetterIsSatisfied(): boolean {
  if (!isCoverLetterRequired()) return true;
  return coverLetterUploadComplete();
}

function attachFileToInput(
  input: HTMLInputElement | null,
  dataBase64: string,
  filename: string,
  fallbackName: string
): boolean {
  if (!input) return false;
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || fallbackName, { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete() || resumeUploading()) return true;
  return attachFileToInput(resumeFileInput(), dataBase64, filename, "resume.pdf");
}

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  if (coverLetterUploadComplete() || coverLetterUploading()) return true;
  return attachFileToInput(coverLetterFileInput(), dataBase64, filename, "cover-letter.pdf");
}

// --- Phone country dial code ----------------------------------------------

async function fillPhoneCountryCode(phoneField: "mobilePhone" | "homePhone"): Promise<boolean> {
  const select = selectRootByField(phoneField);
  if (!select) return true;

  const current = selectSelectedLabel(select);
  if (/united states of america/i.test(current) || /\+1\b/.test(current)) return true;

  return fillAntSelect(select, DAYFORCE_PHONE_COUNTRY, {
    search: "United States",
    fallbacks: ["United States", "+1 United States of America"],
    dropdownClass: DAYFORCE_DROPDOWN_CLASSES[phoneField],
  });
}

/** Required profile/select fields currently empty (excludes resume/cover). */
export function missingRequiredCandidateFields(): string[] {
  const missing: string[] = [];
  const order: DayforceFieldId[] = [
    DAYFORCE_FIELDS.email,
    DAYFORCE_FIELDS.confirmEmail,
    DAYFORCE_FIELDS.firstName,
    DAYFORCE_FIELDS.lastName,
    DAYFORCE_FIELDS.middleName,
    DAYFORCE_FIELDS.mobilePhone,
    DAYFORCE_FIELDS.homePhone,
    DAYFORCE_FIELDS.preferredContactMethod,
    DAYFORCE_FIELDS.country,
    DAYFORCE_FIELDS.state,
    DAYFORCE_FIELDS.address1,
    DAYFORCE_FIELDS.city,
    DAYFORCE_FIELDS.postalCode,
    DAYFORCE_FIELDS.candidateSource,
    DAYFORCE_FIELDS.candidateSourceDescription,
  ];

  for (const id of order) {
    if (!fieldIsPresent(id)) continue;
    if (!fieldIsRequired(id)) continue;
    if (fieldIsFilled(id)) continue;
    missing.push(id);
  }

  missing.push(...missingRequiredHistoryFields());
  if (workHoursIsRequired() && !workHoursIsSatisfied()) {
    missing.push("workHoursAvailability");
  }
  return missing;
}

function editableWorkHistoryForms(): HTMLFormElement[] {
  return Array.from(
    document.querySelectorAll<HTMLFormElement>('form[test-id="workhistory-record"]')
  ).filter((form) => form.querySelector('[test-id="work-history-employername-text-input"]'));
}

function editableEducationHistoryForms(): HTMLFormElement[] {
  return Array.from(
    document.querySelectorAll<HTMLFormElement>('form[test-id="educationhistory-record"]')
  ).filter(
    (form) =>
      form.querySelector(
        'input.ant-input:not([type="hidden"]), textarea.ant-input, input[type="date"]'
      ) != null
  );
}

function historyControlEmpty(el: HTMLInputElement | HTMLTextAreaElement | null): boolean {
  if (!el || el.disabled) return false;
  if (el.type === "checkbox") return false;
  return !(el.value ?? "").trim();
}

function historyControlRequired(el: Element | null): boolean {
  if (!el) return false;
  if (el.getAttribute("aria-required") === "true") return true;
  const item = el.closest(".ant-form-item");
  return item?.querySelector("label.ant-form-item-required") != null;
}

/** Empty required inputs inside open education / employment edit forms. */
export function missingRequiredHistoryFields(): string[] {
  const missing: string[] = [];
  const forms = [...editableWorkHistoryForms(), ...editableEducationHistoryForms()];
  for (const form of forms) {
    for (const el of Array.from(
      form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "input.ant-input, textarea.ant-input, input[type='date']"
      )
    )) {
      if (el.type === "checkbox" || el.type === "hidden") continue;
      if (!historyControlRequired(el)) continue;
      if (!historyControlEmpty(el)) continue;
      missing.push(el.getAttribute("test-id") || el.id || "history-field");
    }
  }
  return missing;
}

const REASON_FOR_LEAVING_TEST_ID = "work-history-reasonforleaving-textarea-input";

function workHistoryReasonInput(
  form: HTMLFormElement
): HTMLTextAreaElement | HTMLInputElement | null {
  return historyInputByTestId(form, REASON_FOR_LEAVING_TEST_ID);
}

function workHistoryReasonFieldId(form: HTMLFormElement, el: Element): string {
  const id = (el as HTMLElement).id?.trim();
  if (id) return id;
  const formId = form.id?.trim();
  return formId ? `${formId}_reasonForLeaving` : `reasonForLeaving-${formId || "unknown"}`;
}

function workHistoryReasonLabel(form: HTMLFormElement): string {
  const company =
    historyInputByTestId(form, "work-history-employername-text-input")?.value?.trim() ?? "";
  const title =
    historyInputByTestId(form, "work-history-positiontitle-text-input")?.value?.trim() ?? "";
  const isCurrent =
    (
      historyInputByTestId(form, "work-history-currentjob-checkbox") as HTMLInputElement | null
    )?.checked === true;

  const role = [title, company].filter(Boolean).join(" at ");
  const prefix = role
    ? `Reason for leaving (${role})`
    : "Reason for leaving this job";
  if (isCurrent) {
    return `${prefix}? Reply with one short simple sentence. If still employed, briefly say why you are interested in a new opportunity.`;
  }
  return `${prefix}? Reply with one short simple sentence.`;
}

/** Required empty Reason For Leaving fields on open work-history edit forms (ChatGPT). */
export function extractWorkHistoryReasonFields(options: {
  onlyInvalid?: boolean;
} = {}): BotFormField[] {
  const onlyInvalid = options.onlyInvalid !== false;
  const fields: BotFormField[] = [];

  for (const form of editableWorkHistoryForms()) {
    const el = workHistoryReasonInput(form);
    if (!el) continue;
    if (!historyControlRequired(el)) continue;
    if (onlyInvalid && !historyControlEmpty(el)) continue;

    fields.push({
      id: workHistoryReasonFieldId(form, el),
      label: workHistoryReasonLabel(form),
      type: "textarea",
      required: true,
      source: "question",
    });
  }

  return fields;
}

/** Fill Reason For Leaving from ChatGPT answers and click each record's Update. */
export async function fillWorkHistoryReasonFields(
  answers: Record<string, string | string[]>
): Promise<void> {
  for (const form of editableWorkHistoryForms()) {
    const el = workHistoryReasonInput(form);
    if (!el || !historyControlRequired(el)) continue;
    if (!historyControlEmpty(el)) continue;

    const field: BotFormField = {
      id: workHistoryReasonFieldId(form, el),
      label: workHistoryReasonLabel(form),
      type: "textarea",
      required: true,
      source: "question",
    };
    const raw = findAnswerForField(field, answers);
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value?.trim()) continue;

    // Keep required employer extras filled before Update (resume import often omits them).
    const company =
      historyInputByTestId(form, "work-history-employername-text-input")?.value?.trim() ?? "";
    const city =
      historyInputByTestId(form, "work-history-city-text-input")?.value?.trim() ?? "";
    fillHistoryText(historyInputByTestId(form, "work-history-divisiondept-text-input"), company);
    fillHistoryText(historyInputByTestId(form, "work-history-supervisor-text-input"), company);
    fillHistoryText(historyInputByTestId(form, "work-history-address1-text-input"), city);

    if (fillHistoryText(el, String(value))) {
      clickHistoryUpdate(form, "workHistory-update-button");
      await sleep(400);
    }
  }
}

function fillHistoryText(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  value: string | undefined,
  options?: { force?: boolean }
): boolean {
  if (!el || el.disabled) return false;
  if (!value?.trim()) return false;
  const current = (el.value ?? "").trim();
  const next = value.trim();
  if (normalizeChoice(current) === normalizeChoice(next)) return false;
  if (current && !options?.force && !isRemoteLikeCity(current)) return false;
  setNativeValue(el, next);
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  return (el.value ?? "").trim().length > 0;
}

function fillHistoryDate(el: HTMLInputElement | null, dateStr: string | undefined): boolean {
  if (!el || el.type !== "date" || el.disabled) return false;
  if ((el.value ?? "").trim()) return false;
  const iso = toIsoDate(dateStr);
  if (!iso) return false;
  setNativeValue(el, iso);
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  return (el.value ?? "").trim().length > 0;
}

function historyInputByTestId(
  form: ParentNode,
  testId: string
): HTMLInputElement | HTMLTextAreaElement | null {
  return byTestId<HTMLInputElement | HTMLTextAreaElement>(testId, form);
}

function historyLabeledControl(
  form: ParentNode,
  titleRe: RegExp
): HTMLInputElement | HTMLTextAreaElement | null {
  for (const label of Array.from(form.querySelectorAll<HTMLLabelElement>("label"))) {
    const title = (label.getAttribute("title") ?? label.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!titleRe.test(title)) continue;
    const forId = label.getAttribute("for");
    if (forId) {
      const byFor = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `#${CSS.escape(forId)}`
      );
      if (byFor) return byFor;
    }
    const near = label
      .closest(".ant-form-item")
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        "input.ant-input, textarea.ant-input, input[type='date']"
      );
    if (near) return near;
  }
  return null;
}

function matchExperienceForForm(
  form: HTMLFormElement,
  experiences: BotExperienceItem[],
  used: Set<number>
): BotExperienceItem | null {
  const title =
    historyInputByTestId(form, "work-history-positiontitle-text-input")?.value?.trim() ?? "";
  const desc =
    historyInputByTestId(form, "work-history-dutiesandresponsibilities-textarea-input")?.value ??
    "";
  const descNorm = normalizeChoice(desc);

  const byTitle: number[] = [];
  for (let i = 0; i < experiences.length; i++) {
    if (used.has(i)) continue;
    if (title && normalizeChoice(experiences[i].title ?? "") === normalizeChoice(title)) {
      byTitle.push(i);
    }
  }

  const preferCompanyInDesc = (indices: number[]): BotExperienceItem | null => {
    for (const i of indices) {
      const company = experiences[i].company?.trim();
      if (company && descNorm.includes(normalizeChoice(company))) {
        used.add(i);
        return experiences[i] ?? null;
      }
    }
    if (indices[0] != null) {
      used.add(indices[0]);
      return experiences[indices[0]] ?? null;
    }
    return null;
  };

  const titled = preferCompanyInDesc(byTitle);
  if (titled) return titled;

  for (let i = 0; i < experiences.length; i++) {
    if (used.has(i)) continue;
    const company = experiences[i].company?.trim();
    if (company && descNorm.includes(normalizeChoice(company))) {
      used.add(i);
      return experiences[i] ?? null;
    }
  }

  return null;
}

function matchEducationForForm(
  form: HTMLFormElement,
  educations: BotEducationItem[],
  used: Set<number>
): BotEducationItem | null {
  const degree =
    historyLabeledControl(form, /^degree|diploma|education level/i)?.value?.trim() ??
    (form.querySelector('[test-id*="degree" i]') as HTMLInputElement | null)?.value?.trim() ??
    "";
  const school =
    historyLabeledControl(form, /^school|university|institution|college/i)?.value?.trim() ?? "";
  const major = historyLabeledControl(form, /^major|field of study/i)?.value?.trim() ?? "";

  for (let i = 0; i < educations.length; i++) {
    if (used.has(i)) continue;
    const edu = educations[i];
    if (school && normalizeChoice(edu.school ?? "") === normalizeChoice(school)) {
      used.add(i);
      return edu;
    }
    if (degree && normalizeChoice(edu.degree ?? "") === normalizeChoice(degree)) {
      used.add(i);
      return edu;
    }
    if (major && normalizeChoice(edu.major ?? "") === normalizeChoice(major)) {
      used.add(i);
      return edu;
    }
  }

  for (let i = 0; i < educations.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    return educations[i] ?? null;
  }
  return null;
}

async function fillHistoryRegionSelectInForm(
  form: HTMLFormElement,
  regionTestId: string,
  which: "country" | "state",
  wanted: string
): Promise<boolean> {
  if (!wanted.trim()) return false;
  const region = form.querySelector(`[test-id="${regionTestId}"]`) ?? form;
  const wrapper =
    which === "country"
      ? region.querySelector<HTMLElement>('[test-id="country-selector"]')
      : region.querySelector<HTMLElement>('[test-id="state-province-selector"]');
  const select = wrapper?.querySelector<HTMLElement>(".ant-select") ?? null;
  if (!select || selectIsDisabled(select)) return false;
  const fallbacks = which === "country" ? ["United States", "United States of America"] : [];
  // Only skip when already correct — Dayforce may prefill another job's state
  // onto remote roles; fillAntSelect replaces mismatched selections.
  if (labelMatchesAny(selectSelectedLabel(select), [wanted, ...fallbacks])) return true;
  return fillAntSelect(select, wanted, {
    search: wanted,
    fallbacks,
  });
}

async function fillWorkHistorySelectInForm(
  form: HTMLFormElement,
  which: "country" | "state",
  wanted: string
): Promise<boolean> {
  return fillHistoryRegionSelectInForm(form, "work-history-country-region", which, wanted);
}

async function fillEducationSelectInForm(
  form: HTMLFormElement,
  which: "country" | "state",
  wanted: string
): Promise<boolean> {
  return fillHistoryRegionSelectInForm(form, "education-history-country-region", which, wanted);
}

function clickHistoryUpdate(form: HTMLFormElement, testId: string): void {
  const btn = byTestId<HTMLButtonElement>(testId, form);
  if (!btn || btn.disabled) return;
  btn.click();
}

async function fillEditableWorkHistoryForm(
  form: HTMLFormElement,
  exp: BotExperienceItem,
  profile: BotProfileDetail
): Promise<boolean> {
  let changed = false;
  const location = resolveWorkHistoryLocation(exp.location, profile);
  const forceLocation = location.fromProfile;

  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-positiontitle-text-input"),
      exp.title
    ) || changed;
  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-employername-text-input"),
      exp.company
    ) || changed;
  changed =
    fillHistoryDate(
      historyInputByTestId(form, "work-history-startdate-datepicker") as HTMLInputElement | null,
      exp.startDate
    ) || changed;

  if (!isCurrentRole(exp.endDate)) {
    changed =
      fillHistoryDate(
        historyInputByTestId(form, "work-history-enddate-datepicker") as HTMLInputElement | null,
        exp.endDate
      ) || changed;
  } else {
    const current = historyInputByTestId(
      form,
      "work-history-currentjob-checkbox"
    ) as HTMLInputElement | null;
    if (current && !current.checked) {
      const clickTarget = current.closest("label") ?? current;
      clickTarget.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, view: window, buttons: 1 })
      );
      if (!current.checked) current.click();
      changed = true;
    }
  }

  if (await fillWorkHistorySelectInForm(form, "country", DAYFORCE_COUNTRY)) changed = true;
  await sleep(200);
  const stateLabel = resolveStateOptionLabel(location.state);
  if (stateLabel && (await fillWorkHistorySelectInForm(form, "state", stateLabel))) {
    changed = true;
  }

  changed =
    fillHistoryText(historyInputByTestId(form, "work-history-city-text-input"), location.city, {
      force: forceLocation,
    }) || changed;

  // Required employer extras that resume parse often omits.
  const company = exp.company?.trim() ?? "";
  const city =
    historyInputByTestId(form, "work-history-city-text-input")?.value?.trim() ||
    location.city?.trim() ||
    "";

  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-divisiondept-text-input"),
      company
    ) || changed;
  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-supervisor-text-input"),
      company
    ) || changed;
  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-address1-text-input"),
      city
    ) || changed;
  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-zippostalcode-text-input"),
      profile.zipCode?.trim()
    ) || changed;

  const duties = (exp.descriptionLines ?? []).join("\n").trim();
  changed =
    fillHistoryText(
      historyInputByTestId(form, "work-history-dutiesandresponsibilities-textarea-input"),
      duties
    ) || changed;

  if (changed) {
    clickHistoryUpdate(form, "workHistory-update-button");
    await sleep(400);
  }
  return changed;
}

async function fillEditableEducationHistoryForm(
  form: HTMLFormElement,
  edu: BotEducationItem,
  profile: BotProfileDetail
): Promise<boolean> {
  let changed = false;

  changed =
    fillHistoryText(
      historyLabeledControl(form, /^school|university|institution|college/i),
      edu.school
    ) || changed;
  changed =
    fillHistoryText(
      historyLabeledControl(form, /^degree|diploma|education level/i),
      edu.degree
    ) || changed;
  changed =
    fillHistoryText(historyLabeledControl(form, /^major|field of study/i), edu.major) || changed;
  changed =
    fillHistoryDate(
      historyLabeledControl(form, /^start/i) as HTMLInputElement | null,
      edu.startDate
    ) || changed;
  if (!isCurrentRole(edu.endDate)) {
    changed =
      fillHistoryDate(
        historyLabeledControl(form, /^end|graduat/i) as HTMLInputElement | null,
        edu.endDate
      ) || changed;
  }

  if (await fillEducationSelectInForm(form, "country", DAYFORCE_COUNTRY)) changed = true;
  await sleep(200);
  const stateLabel = resolveStateOptionLabel(profile.state);
  if (stateLabel && (await fillEducationSelectInForm(form, "state", stateLabel))) {
    changed = true;
  }

  changed =
    fillHistoryText(
      historyInputByTestId(form, "education-history-city-text-input") ??
        historyLabeledControl(form, /^city/i),
      profile.city?.trim(),
      { force: true }
    ) || changed;

  if (changed) {
    clickHistoryUpdate(form, "educationHistory-update-button");
    await sleep(400);
  }
  return changed;
}

/**
 * Fill empty fields on open education / employment history edit forms from
 * applicationResume, then click each record's Update.
 */
export async function fillHistoryFromResume(
  resume: BotApplicationResume | null | undefined,
  profile: BotProfileDetail
): Promise<void> {
  if (!resume) return;

  const experiences = (resume.experience ?? []).filter(
    (e) => e.company?.trim() || e.title?.trim()
  );
  const educations = (resume.education ?? []).filter(
    (e) => e.school?.trim() || e.degree?.trim() || e.major?.trim()
  );

  const usedExp = new Set<number>();
  for (const form of editableWorkHistoryForms()) {
    const exp = matchExperienceForForm(form, experiences, usedExp);
    if (exp) await fillEditableWorkHistoryForm(form, exp, profile);
  }

  const usedEdu = new Set<number>();
  for (const form of editableEducationHistoryForms()) {
    const edu = matchEducationForForm(form, educations, usedEdu);
    if (edu) await fillEditableEducationHistoryForm(form, edu, profile);
  }
}

export async function fillCandidateInfoForm(
  profile: BotProfileDetail,
  resume?: BotApplicationResume | null
): Promise<void> {
  const values = buildCandidateInfoValues(profile);

  // Text fields first (email / name / address).
  for (const id of [
    DAYFORCE_FIELDS.email,
    DAYFORCE_FIELDS.confirmEmail,
    DAYFORCE_FIELDS.firstName,
    DAYFORCE_FIELDS.lastName,
    DAYFORCE_FIELDS.linkedin,
    DAYFORCE_FIELDS.address1,
    DAYFORCE_FIELDS.address2,
    DAYFORCE_FIELDS.city,
    DAYFORCE_FIELDS.county,
    DAYFORCE_FIELDS.postalCode,
  ] as DayforceFieldId[]) {
    if (!fieldIsPresent(id)) continue;
    if (!fieldIsRequired(id)) continue;
    const value = values[id];
    if (value) fillTextField(id, value);
  }

  // Middle name: profile value, else NA when required.
  if (fieldIsPresent(DAYFORCE_FIELDS.middleName) && fieldIsRequired(DAYFORCE_FIELDS.middleName)) {
    const middle = values[DAYFORCE_FIELDS.middleName]?.trim() || "NA";
    if (!fieldIsFilled(DAYFORCE_FIELDS.middleName)) {
      fillTextField(DAYFORCE_FIELDS.middleName, middle);
    }
  }

  // Phones (dial code + number). Home only when required.
  if (fieldIsPresent(DAYFORCE_FIELDS.mobilePhone) && fieldIsRequired(DAYFORCE_FIELDS.mobilePhone)) {
    await fillPhoneCountryCode("mobilePhone");
    const phone = values[DAYFORCE_FIELDS.mobilePhone];
    if (phone) fillTextField(DAYFORCE_FIELDS.mobilePhone, phone);
  }
  if (fieldIsPresent(DAYFORCE_FIELDS.homePhone) && fieldIsRequired(DAYFORCE_FIELDS.homePhone)) {
    await fillPhoneCountryCode("homePhone");
    const phone = values[DAYFORCE_FIELDS.homePhone] ?? values[DAYFORCE_FIELDS.mobilePhone];
    if (phone) fillTextField(DAYFORCE_FIELDS.homePhone, phone);
  }

  if (
    fieldIsPresent(DAYFORCE_FIELDS.preferredContactMethod) &&
    fieldIsRequired(DAYFORCE_FIELDS.preferredContactMethod)
  ) {
    await fillPreferredContactMethod();
  }

  if (fieldIsPresent(DAYFORCE_FIELDS.country) && fieldIsRequired(DAYFORCE_FIELDS.country)) {
    await fillAntSelect(selectRootByField(DAYFORCE_FIELDS.country), DAYFORCE_COUNTRY, {
      search: "United States",
      fallbacks: ["United States"],
    });
    await sleep(400);
  }

  if (fieldIsPresent(DAYFORCE_FIELDS.state) && fieldIsRequired(DAYFORCE_FIELDS.state)) {
    const stateSelect = selectRootByField(DAYFORCE_FIELDS.state);
    // State enables after country — wait briefly if still disabled.
    const deadline = Date.now() + 4000;
    while (stateSelect && selectIsDisabled(stateSelect) && Date.now() < deadline) {
      await sleep(200);
    }
    const state = values[DAYFORCE_FIELDS.state];
    if (state) {
      await fillAntSelect(stateSelect, state, { search: state });
    }
  }

  if (
    fieldIsPresent(DAYFORCE_FIELDS.candidateSource) &&
    fieldIsRequired(DAYFORCE_FIELDS.candidateSource)
  ) {
    await fillCandidateSource();
    await sleep(400);
  }

  // Additional details may mount after Job Board / Other is selected.
  if (
    fieldIsPresent(DAYFORCE_FIELDS.candidateSourceDescription) &&
    fieldIsRequired(DAYFORCE_FIELDS.candidateSourceDescription)
  ) {
    fillTextField(
      DAYFORCE_FIELDS.candidateSourceDescription,
      DAYFORCE_CANDIDATE_SOURCE_DETAILS
    );
  }

  await fillHistoryFromResume(resume, profile);
  await fillWorkHoursAvailability();
}

/** True when the References section is present and marked required (*). */
export function isReferencesRequired(): boolean {
  const section = byTestId("reference");
  if (!section) return false;
  const title = byTestId("reference-title", section) ?? section;
  if (title.querySelector(".text-red-500")) return true;
  if (/\*/.test(title.textContent ?? "")) return true;
  return section.querySelector("label.ant-form-item-required") != null;
}

function workHoursSection(): HTMLElement | null {
  return byTestId<HTMLElement>("work-hours") ?? byTestId<HTMLElement>("work-hours-availability");
}

function workHoursForm(): HTMLFormElement | null {
  return (
    document.querySelector<HTMLFormElement>("form#workHoursAvailability") ??
    workHoursSection()?.querySelector("form") ??
    null
  );
}

/** Section present and required (asterisk / instructions / validation error). */
export function workHoursIsRequired(): boolean {
  const section = workHoursSection();
  if (!section) return false;
  const title = byTestId("work-hours-title", section);
  if (title?.querySelector(".text-red-500")) return true;
  if (/\*/.test(title?.textContent ?? "")) return true;
  if (byTestId("work-hours-required-instructions", section)) return true;
  if (byTestId("work-hours-required-error", section)) return true;
  return false;
}

function dayIsCheckedInput(row: Element): HTMLInputElement | null {
  return (
    row.querySelector<HTMLInputElement>("input[type='checkbox'][id*='_isChecked']") ??
    row.querySelector<HTMLInputElement>("input[type='checkbox']")
  );
}

function workHoursRow(form: HTMLFormElement, day: string): HTMLElement | null {
  return byTestId<HTMLElement>(`work-hours-row-${day}`, form);
}

function timeInputsInWorkHoursRow(row: HTMLElement): {
  start: HTMLInputElement | null;
  end: HTMLInputElement | null;
} {
  const times = Array.from(row.querySelectorAll<HTMLInputElement>("input[type='time']"));
  const start =
    row.querySelector<HTMLInputElement>("input[type='time'][id$='_start']") ??
    byTestId("start-time-1", row)?.querySelector<HTMLInputElement>("input") ??
    times[0] ??
    null;
  const end =
    row.querySelector<HTMLInputElement>("input[type='time'][id$='_end']") ??
    byTestId("end-time-1", row)?.querySelector<HTMLInputElement>("input") ??
    times.find((el) => el !== start) ??
    null;
  return { start, end };
}

function formHasWorkHourTimeInputs(form: HTMLFormElement): boolean {
  return form.querySelector("input[type='time']") != null;
}

function timeInputValue(input: HTMLInputElement | null | undefined): string {
  return (input?.value ?? "").trim();
}

function timeValueMatches(actual: string, expected: string): boolean {
  if (!actual) return false;
  return actual === expected || actual.startsWith(`${expected}:`);
}

function rowTimeSlotFilled(row: HTMLElement): boolean {
  const { start, end } = timeInputsInWorkHoursRow(row);
  if (!start && !end) return false;
  return timeInputValue(start).length > 0 && timeInputValue(end).length > 0;
}

function workHoursRowHasCompleteSlot(row: HTMLElement, dayBox: HTMLInputElement): boolean {
  if (rowTimeSlotFilled(row)) return true;

  const slotBoxes = Array.from(
    row.querySelectorAll<HTMLInputElement>("input[type='checkbox']")
  ).filter((el) => el !== dayBox && !el.id.includes("_isChecked") && !el.disabled);
  if (slotBoxes.some((el) => el.checked)) return true;

  const selects = Array.from(
    row.querySelectorAll<HTMLElement>(".ant-select:not(.ant-select-disabled)")
  );
  if (
    selects.some((sel) => {
      const label = selectSelectedLabel(sel);
      return Boolean(label.trim()) && !/^select|choose|unavailable/i.test(label);
    })
  ) {
    return true;
  }

  return false;
}

function workHoursHasSelectedSlot(form: HTMLFormElement): boolean {
  let hasCompleteDay = false;
  for (const row of Array.from(
    form.querySelectorAll<HTMLElement>("[test-id^='work-hours-row-']")
  )) {
    const dayBox = dayIsCheckedInput(row);
    if (!dayBox?.checked) continue;
    if (workHoursRowHasCompleteSlot(row, dayBox)) {
      hasCompleteDay = true;
      continue;
    }
    // Checked day with empty required times — form will not submit.
    const times = timeInputsInWorkHoursRow(row);
    if (times.start || times.end) return false;
  }
  return hasCompleteDay;
}

export function workHoursIsSatisfied(): boolean {
  const form = workHoursForm();
  if (!form) return !workHoursIsRequired();
  const dayChecked = Array.from(
    form.querySelectorAll<HTMLInputElement>("input[type='checkbox'][id*='_isChecked']")
  ).some((el) => el.checked);
  if (!dayChecked) return false;
  return workHoursHasSelectedSlot(form);
}

function setCheckboxInput(input: HTMLInputElement, checked: boolean): void {
  if (input.checked === checked) return;
  const clickTarget = input.closest("label") ?? input;
  clickTarget.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, view: window, buttons: 1 })
  );
  if (input.checked !== checked) input.click();
}

function clickCheckboxInput(input: HTMLInputElement): void {
  setCheckboxInput(input, true);
}

function fillTimeInput(input: HTMLInputElement | null, value: string): boolean {
  if (!input || input.disabled) return false;
  if (timeValueMatches(timeInputValue(input), value)) return true;
  setNativeValue(input, value);
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return timeValueMatches(timeInputValue(input), value);
}

async function clickWorkHoursUpdate(form: HTMLFormElement): Promise<boolean> {
  const update =
    byTestId<HTMLButtonElement>("work-hours-update-button", form) ??
    form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!update || update.disabled) return false;
  update.click();
  await sleep(300);
  return true;
}

const WORK_HOUR_WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
] as const;
const WORK_HOUR_WEEKENDS = ["saturday", "sunday"] as const;
const WORK_HOUR_DAY_ORDER = [...WORK_HOUR_WEEKDAYS, ...WORK_HOUR_WEEKENDS] as const;

const WORK_HOURS_START = "09:00";
const WORK_HOURS_END = "18:00";

function workHoursTimeInputsMatchDesired(form: HTMLFormElement): boolean {
  for (const day of WORK_HOUR_WEEKENDS) {
    const row = workHoursRow(form, day);
    if (!row) continue;
    const dayBox = dayIsCheckedInput(row);
    if (dayBox?.checked) return false;
  }
  let weekdayFilled = false;
  for (const day of WORK_HOUR_WEEKDAYS) {
    const row = workHoursRow(form, day);
    if (!row) continue;
    const dayBox = dayIsCheckedInput(row);
    if (!dayBox?.checked) return false;
    const { start, end } = timeInputsInWorkHoursRow(row);
    if (
      !timeValueMatches(timeInputValue(start), WORK_HOURS_START) ||
      !timeValueMatches(timeInputValue(end), WORK_HOURS_END)
    ) {
      return false;
    }
    weekdayFilled = true;
  }
  return weekdayFilled;
}

async function fillWorkHoursTimeInputs(form: HTMLFormElement): Promise<boolean> {
  if (workHoursTimeInputsMatchDesired(form)) {
    if (workHoursIsSatisfied()) return true;
    await clickWorkHoursUpdate(form);
    return workHoursIsSatisfied();
  }

  for (const day of WORK_HOUR_WEEKENDS) {
    const row = workHoursRow(form, day);
    if (!row) continue;
    const dayBox = dayIsCheckedInput(row);
    if (!dayBox?.checked) continue;
    setCheckboxInput(dayBox, false);
    await sleep(150);
  }

  for (const day of WORK_HOUR_WEEKDAYS) {
    const row = workHoursRow(form, day);
    if (!row) continue;
    const dayBox = dayIsCheckedInput(row);
    if (dayBox && !dayBox.checked) {
      setCheckboxInput(dayBox, true);
      await sleep(250);
    }
    const { start, end } = timeInputsInWorkHoursRow(row);
    fillTimeInput(start, WORK_HOURS_START);
    fillTimeInput(end, WORK_HOURS_END);
    await sleep(80);
  }

  await clickWorkHoursUpdate(form);
  return workHoursIsSatisfied() || workHoursTimeInputsMatchDesired(form);
}

async function fillTimeSlotsInWorkHoursRow(row: HTMLElement): Promise<boolean> {
  const dayBox = dayIsCheckedInput(row);

  const { start, end } = timeInputsInWorkHoursRow(row);
  if (start || end) {
    const startOk = fillTimeInput(start, WORK_HOURS_START);
    const endOk = fillTimeInput(end, WORK_HOURS_END);
    return startOk && endOk;
  }

  // Preferred: dedicated time-slot checkboxes (up to two per day).
  const slotBoxes = Array.from(
    row.querySelectorAll<HTMLInputElement>("input[type='checkbox']")
  ).filter((el) => el !== dayBox && !el.id.includes("_isChecked") && !el.disabled);

  let selected = 0;
  for (const box of slotBoxes) {
    if (selected >= 2) break;
    if (!box.checked) clickCheckboxInput(box);
    if (box.checked) selected++;
    await sleep(100);
  }
  if (selected > 0) return true;

  // Fallback: start/end (or single) ant-select time pickers.
  const selects = Array.from(
    row.querySelectorAll<HTMLElement>(".ant-select:not(.ant-select-disabled)")
  );
  if (selects.length >= 2) {
    const startOk = await fillAntSelect(selects[0]!, "9:00 AM", {
      search: "9:00",
      fallbacks: ["09:00", "8:00 AM", "8:00", "9:00"],
    });
    const endOk = await fillAntSelect(selects[1]!, "6:00 PM", {
      search: "6:00",
      fallbacks: ["18:00", "5:00 PM", "17:00", "6:00"],
    });
    return startOk || endOk;
  }
  if (selects.length === 1) {
    return fillAntSelect(selects[0]!, "Morning", {
      search: "Morning",
      fallbacks: ["Anytime", "All Day", "Full Day", "Day", "9:00"],
    });
  }

  // Some tenants expose an "Add" control that reveals slots.
  const addBtn = Array.from(row.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    /add|time|slot/i.test(btn.textContent ?? btn.getAttribute("aria-label") ?? "")
  );
  if (addBtn && !addBtn.disabled) {
    addBtn.click();
    await sleep(350);
    return fillTimeSlotsInWorkHoursRow(row);
  }

  return false;
}

/**
 * Fill required Work Hours Availability: weekdays 09:00–18:00, weekends off.
 */
export async function fillWorkHoursAvailability(): Promise<boolean> {
  if (!workHoursIsRequired()) return true;

  const form = workHoursForm();
  if (!form) return false;

  if (formHasWorkHourTimeInputs(form)) {
    return fillWorkHoursTimeInputs(form);
  }

  if (workHoursIsSatisfied()) return true;

  for (const day of WORK_HOUR_DAY_ORDER) {
    const row = workHoursRow(form, day);
    if (!row) continue;
    const dayBox = dayIsCheckedInput(row);
    if (!dayBox) continue;

    if (!dayBox.checked) {
      clickCheckboxInput(dayBox);
      await sleep(400);
    }
    if (!dayBox.checked) continue;

    const filled = await fillTimeSlotsInWorkHoursRow(row);
    if (!filled) {
      // Day alone may not be enough; try next weekday.
      continue;
    }

    await clickWorkHoursUpdate(form);
    return workHoursIsSatisfied() || filled;
  }

  return workHoursIsSatisfied();
}

export function findApplicationNextButton(): HTMLButtonElement | null {
  const btn = byTestId<HTMLButtonElement>("application-next-step");
  if (!btn || btn.disabled) return null;
  return btn;
}

export function clickApplicationNext(): boolean {
  const btn = findApplicationNextButton();
  if (!btn) return false;
  btn.scrollIntoView({ block: "center", inline: "nearest" });
  btn.click();
  return true;
}

export function isApplicationNextEnabled(): boolean {
  return findApplicationNextButton() != null;
}
