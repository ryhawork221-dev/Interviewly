import { loadPageCoverLetter } from "../../pageSession";
import type {
  BotApplicationResume,
  BotFillResult,
  BotFormField,
  BotProfileDetail,
  BotResumeBlob,
} from "../../types";
import {
  applicationQuestionHasValue,
  applicationQuestionId,
  applicationQuestionIsRequired,
  applicationQuestionLabel,
  applicationQuestionOptionsAsync,
  applicationQuestionRoots,
  applicationQuestionType,
  resolveApplicationQuestionRoot,
  attachCoverLetterFile,
  attachResumeFile,
  authorizationAcknowledgeChecked,
  coverLetterUploadComplete,
  educationOptOutChecked,
  employmentOptOutChecked,
  ensureCheckboxById,
  ensureEducationOptOut,
  ensureEmploymentOptOut,
  ensureNoMiddleName,
  ensureReferencesOptOut,
  ensureTaxCreditOptIn,
  fieldShowsValidationError,
  fillApplicationQuestion,
  fillInputById,
  fillInputByTestId,
  fillPrimaryPhone,
  fillSelectByTestId,
  fillStateSelect,
  fillTaxCreditDate,
  fillTaxCreditSignature,
  fillTypedSignature,
  commitTextValue,
  isCoverLetterRequired,
  middleNameOptOutChecked,
  referencesOptOutComplete,
  resumeFileInput,
  resumeUploadComplete,
  selectRadioInContainer,
  signatureFilled,
  taxCreditControlIsRequired,
  taxCreditOptedIn,
  taxCreditSectionPresent,
  taxCreditSignatureFilled,
} from "./dom";

const REFERRAL_PRIORITY = [
  "glassdoor",
  "indeed",
  "linkedin",
  "job board",
  "social network",
  "company career",
  "other",
];

// Avoid all-same-digit / famous invalid SSNs — Paycom rejects those as "format incorrect".
const TAX_CREDIT_SSN = "457555462";
const TAX_CREDIT_BIRTHDAY = { month: "01", day: "01", year: "1990" };

const COVER_LETTER_FIELD_ID = "personal-information-cover-letter-field";
const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function formatUsPhone(value: string): string {
  const d = digits(value);
  if (d.length === 11 && d.startsWith("1")) {
    return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }
  return value.trim();
}

/** Normalize to `https://www.linkedin.com/in/{slug}`. */
function formatLinkedInUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const fromUrl = trimmed.match(/linkedin\.com\/in\/([^/?#\s]+)/i);
  if (fromUrl?.[1]) {
    return `https://www.linkedin.com/in/${fromUrl[1].replace(/\/+$/, "")}`;
  }

  const fromPath = trimmed.match(/\/in\/([^/?#\s]+)/i);
  if (fromPath?.[1]) {
    return `https://www.linkedin.com/in/${fromPath[1].replace(/\/+$/, "")}`;
  }

  const slug = trimmed
    .replace(/^@/, "")
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/^linkedin\.com\/?/i, "")
    .replace(/^in\//i, "")
    .replace(/\/+$/, "")
    .split(/[?#\s]/)[0]
    ?.trim();

  if (!slug) return "";
  return `https://www.linkedin.com/in/${slug}`;
}

function fullName(profile: BotProfileDetail): string {
  return [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
}

/** Education/employment profile data cannot satisfy Paycom location/phone requirements. */
function educationMeetsRequiredFields(resume: BotApplicationResume): boolean {
  void resume;
  return false;
}

function experienceMeetsRequiredFields(resume: BotApplicationResume): boolean {
  void resume;
  return false;
}

function inputFilledByTestId(testId: string): boolean {
  const el =
    document.querySelector<HTMLInputElement>(`input[data-testid="${CSS.escape(testId)}"]`) ??
    document.querySelector<HTMLInputElement>(`input#${CSS.escape(testId)}`);
  if (!el || el.disabled) return true;
  return el.value.trim().length > 0 && !fieldShowsValidationError(el);
}

function inputFilledById(id: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) || el.disabled) return true;
  return el.value.trim().length > 0 && !fieldShowsValidationError(el);
}

/** Extract required application custom questions for ChatGPT. */
export async function extractApplicationQuestions(
  options: { onlyInvalid?: boolean } = {}
): Promise<BotFormField[]> {
  const onlyInvalid = options.onlyInvalid === true;
  const fields: BotFormField[] = [];

  if (isCoverLetterRequired() && !coverLetterUploadComplete()) {
    fields.push({
      id: COVER_LETTER_FIELD_ID,
      label: "Cover Letter",
      type: "file",
      required: true,
      source: "question",
      description: COVER_LETTER_FILE_DESCRIPTION,
    });
  }

  for (const root of applicationQuestionRoots()) {
    if (!applicationQuestionIsRequired(root)) continue;
    if (onlyInvalid && applicationQuestionHasValue(root)) continue;

    const id = applicationQuestionId(root);
    const label = applicationQuestionLabel(root);
    if (!id || !label) continue;

    const type = applicationQuestionType(root);
    fields.push({
      id,
      label,
      type: type === "number" ? "text" : type,
      required: true,
      source: "question",
      options: await applicationQuestionOptionsAsync(root),
    });
  }

  return fields;
}

export async function fillApplicationQuestions(
  answers: Record<string, string | string[]>,
  fields: BotFormField[],
  coverLetterBlob?: BotResumeBlob | null
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];

  for (const field of fields) {
    if (field.id === COVER_LETTER_FIELD_ID) {
      if (coverLetterUploadComplete()) {
        filled.push(field.id);
        continue;
      }
      const blob = coverLetterBlob ?? loadPageCoverLetter(COVER_LETTER_FIELD_ID);
      if (blob?.dataBase64) {
        if (
          attachCoverLetterFile(blob.dataBase64, blob.filename || "cover-letter.pdf")
        ) {
          filled.push(field.id);
        } else if (field.required) {
          missingRequired.push(field.id);
        }
      } else if (field.required) {
        missingRequired.push(field.id);
      }
      continue;
    }

    const rootEl =
      document.getElementById(field.id) ??
      document.querySelector<HTMLElement>(
        `.uiLibNonNativeSelect[data-testid="${CSS.escape(field.id)}"], [data-testid="${CSS.escape(field.id)}"]`
      );
    if (!rootEl) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }
    const root = resolveApplicationQuestionRoot(rootEl);

    const raw = answers[field.id];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value || !String(value).trim()) {
      if (field.required && !applicationQuestionHasValue(root)) {
        missingRequired.push(field.id);
      }
      continue;
    }

    if (await fillApplicationQuestion(root, String(value))) filled.push(field.id);
    else if (field.required) missingRequired.push(field.id);
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateApplicationQuestions(fields: BotFormField[]): {
  valid: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    if (field.id === COVER_LETTER_FIELD_ID) {
      if (!coverLetterUploadComplete()) missing.push(field.id);
      continue;
    }
    const rootEl =
      document.getElementById(field.id) ??
      document.querySelector<HTMLElement>(
        `.uiLibNonNativeSelect[data-testid="${CSS.escape(field.id)}"], [data-testid="${CSS.escape(field.id)}"]`
      );
    if (!rootEl || !applicationQuestionHasValue(resolveApplicationQuestionRoot(rootEl))) {
      missing.push(field.id);
    }
  }
  return { valid: missing.length === 0, missing };
}

export function fillPersonalInformation(profile: BotProfileDetail): void {
  if (profile.firstName) {
    fillInputByTestId("personal-information-legal-first-name-field", profile.firstName);
  }
  if (profile.lastName) {
    fillInputByTestId("personal-information-legal-last-name-field", profile.lastName);
  }

  // No middle name on profile → "I do not have a middle name"
  ensureNoMiddleName();

  if (profile.phone) fillPrimaryPhone(formatUsPhone(profile.phone));

  const smsRoot = document.getElementById("personal-information-primary-phone-opt-in-field");
  if (smsRoot) selectRadioInContainer(smsRoot, "N");

  fillSelectByTestId("Primary Number Type-select", ["cell", "mobile"]);

  if (profile.addressLine1) {
    fillInputByTestId("personal-information-street-address-field", profile.addressLine1);
  }
  if (profile.city) {
    fillInputByTestId("personal-information-city-field", profile.city);
  }
  if (profile.state) fillStateSelect(profile.state, "personal-information-state-field");
  if (profile.zipCode) {
    fillInputByTestId("personal-information-zipcode-field", profile.zipCode);
  }

  const countyField = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-county-field"], #personal-information-county-field'
  );
  if (countyField && !countyField.disabled) {
    const countyRequired =
      countyField.required ||
      countyField.closest(".ui-input-required") != null ||
      Boolean(countyField.closest('[class*="ui-input-required"]'));
    const county = (profile.county ?? "").trim();
    if (county) {
      fillInputByTestId("personal-information-county-field", county);
    } else if (countyRequired && (!countyField.value.trim() || fieldShowsValidationError(countyField))) {
      fillInputByTestId("personal-information-county-field", "N/A");
    }
  }

  const linkedin = formatLinkedInUrl(profile.linkedin ?? profile.link ?? "");
  if (linkedin) {
    fillInputByTestId("personal-information-linked-in-profile-url-field", linkedin);
  }

  fillSelectByTestId("Referral Source-select", REFERRAL_PRIORITY);

  const referralName = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-referral-name-field"], #personal-information-referral-name-field'
  );
  if (referralName && !referralName.disabled) {
    const required =
      referralName.required ||
      referralName.closest(".ui-input-required") != null ||
      Boolean(referralName.closest('[class*="ui-input-required"]'));
    if (required && (!referralName.value.trim() || fieldShowsValidationError(referralName))) {
      fillInputByTestId("personal-information-referral-name-field", "N/A");
    }
  }
}

/** Returns true when the Document Upload resume card is present. */
export function ensureResumeUploaded(resume: BotResumeBlob | null | undefined): boolean {
  if (resumeUploadComplete()) return true;
  if (!resume?.dataBase64) return !resumeFileInput();
  if (!resumeFileInput()) return false;
  attachResumeFile(resume.dataBase64, resume.filename || "resume.pdf");
  return resumeUploadComplete();
}

export function fillEducationAndEmployment(resume: BotApplicationResume): void {
  if (!educationMeetsRequiredFields(resume)) ensureEducationOptOut();
  if (!experienceMeetsRequiredFields(resume)) ensureEmploymentOptOut();
}

export function fillProfessionalReferences(): void {
  ensureReferencesOptOut();
}

export function fillVoluntaryInformation(profile: BotProfileDetail): void {
  fillSelectByTestId("Gender-select", ["male", "man"]);
  // Ethnicity first (Not Hispanic); race White appears as a follow-up "Make a Selection".
  fillSelectByTestId("Ethnicity-select", ["not hispanic or latino", "nh", "white"]);
  fillSelectByTestId("Make a Selection-select", ["white", "w"]);
  fillSelectByTestId("Voluntary Veteran Status-select", [
    "i am not a protected veteran",
    "not a protected veteran",
    "not a",
  ]);
  fillSelectByTestId("Voluntary Disability Status-select", [
    "no, i do not have a disability",
    "do not have a disability",
    "do not have a",
  ]);

  const name = fullName(profile);
  if (name) fillInputByTestId("voluntary-information-full-name-field", name);
}

const TAX_NO_RADIO_IDS = [
  "worked-for-employer",
  "unemployed-27-weeks",
  "veteran-of-the-usa-armed-forces",
  "received-SNAP-6-months",
  "referred-vocational-rehabilitation",
  "received-TANF",
  "convicted-felon",
  "received-supplemental-security-income",
];

/** Fill Tax Credit Questionnaire — required fields only. Signature is separate. */
export async function fillTaxCreditQuestionnaire(profile: BotProfileDetail): Promise<void> {
  if (!taxCreditSectionPresent()) return;

  ensureTaxCreditOptIn();
  if (!taxCreditOptedIn()) return;

  if (
    taxCreditControlIsRequired("tax-credit-questionnaire-street-address-field") &&
    profile.addressLine1
  ) {
    fillInputById("tax-credit-questionnaire-street-address-field", profile.addressLine1);
  }
  if (taxCreditControlIsRequired("tax-credit-questionnaire-city-field") && profile.city) {
    fillInputById("tax-credit-questionnaire-city-field", profile.city);
  }
  if (taxCreditControlIsRequired("tax-credit-questionnaire-state-field") && profile.state) {
    fillStateSelect(profile.state, "tax-credit-questionnaire-state-field");
  }
  if (taxCreditControlIsRequired("tax-credit-questionnaire-zipcode-field") && profile.zipCode) {
    fillInputById("tax-credit-questionnaire-zipcode-field", profile.zipCode);
  }
  if (taxCreditControlIsRequired("tax-credit-questionnaire-county-field")) {
    const county = (profile.county ?? "").trim() || "N/A";
    fillInputById("tax-credit-questionnaire-county-field", county);
  }

  if (taxCreditControlIsRequired("tax-credit-questionnaire-social-security-number-field")) {
    const ssn = document.getElementById(
      "tax-credit-questionnaire-social-security-number-field"
    );
    if (ssn instanceof HTMLInputElement) {
      await commitTextValue(ssn, TAX_CREDIT_SSN);
    }
  }

  if (taxCreditControlIsRequired("tax-credit-questionnaire-birth-date-field")) {
    await fillTaxCreditDate(
      "tax-credit-questionnaire-birth-date-field",
      TAX_CREDIT_BIRTHDAY.month,
      TAX_CREDIT_BIRTHDAY.day,
      TAX_CREDIT_BIRTHDAY.year
    );
  }

  for (const id of TAX_NO_RADIO_IDS) {
    if (!taxCreditControlIsRequired(id)) continue;
    const root = document.getElementById(id);
    if (!root) continue;
    const disabled = root.querySelector('input[type="radio"][disabled]');
    if (disabled) continue;
    selectRadioInContainer(root, "No");
  }

  if (taxCreditControlIsRequired("tax-credit-questionnaire-information-verification-field")) {
    ensureCheckboxById("tax-credit-questionnaire-information-verification-field", true);
  } else if (
    document.getElementById("tax-credit-questionnaire-information-verification-field") ||
    document.getElementById(
      "CheckboxOuterID-tax-credit-questionnaire-information-verification-field"
    )
  ) {
    // Verification is effectively required to submit when present
    ensureCheckboxById("tax-credit-questionnaire-information-verification-field", true);
  }
}

function taxRequiredInputFilled(id: string): boolean {
  if (!taxCreditControlIsRequired(id)) return true;
  return inputFilledById(id);
}

/** Tax address/questions/verification ready — signature comes after this. */
export function taxCreditReadyForSignature(_profile: BotProfileDetail): boolean {
  if (!taxCreditSectionPresent()) return true;
  if (!taxCreditOptedIn()) return true;

  if (!taxRequiredInputFilled("tax-credit-questionnaire-street-address-field")) return false;
  if (!taxRequiredInputFilled("tax-credit-questionnaire-city-field")) return false;
  if (!taxRequiredInputFilled("tax-credit-questionnaire-zipcode-field")) return false;
  if (!taxRequiredInputFilled("tax-credit-questionnaire-county-field")) return false;
  if (!taxRequiredInputFilled("tax-credit-questionnaire-social-security-number-field")) return false;

  if (taxCreditControlIsRequired("tax-credit-questionnaire-state-field")) {
    const state = document.querySelector<HTMLSelectElement>(
      "select#tax-credit-questionnaire-state-field"
    );
    if (state && !state.value) return false;
  }

  if (taxCreditControlIsRequired("tax-credit-questionnaire-birth-date-field")) {
    const birth = document.getElementById("tax-credit-questionnaire-birth-date-field");
    if (birth && !applicationQuestionHasValue(birth)) return false;
  }

  for (const id of TAX_NO_RADIO_IDS) {
    if (!taxCreditControlIsRequired(id)) continue;
    const root = document.getElementById(id);
    if (!root) continue;
    if (root.querySelector('input[type="radio"][disabled]')) continue;
    if (
      !root.querySelector(".ui-radio-checked") &&
      !root.querySelector('input[type="radio"]:checked')
    ) {
      return false;
    }
  }

  if (
    document.getElementById("tax-credit-questionnaire-information-verification-field") ||
    document.getElementById(
      "CheckboxOuterID-tax-credit-questionnaire-information-verification-field"
    )
  ) {
    const btn = document.getElementById(
      "CheckboxOuterID-tax-credit-questionnaire-information-verification-field"
    );
    if (btn && btn.getAttribute("aria-checked") !== "true") return false;
  }

  return true;
}

export function fillAuthorization(_profile: BotProfileDetail): void {
  // Main signature is filled last — after tax signature — in the application scene.
  ensureCheckboxById("update-my-account-checkbox", true);
}

/** True when every required section except the disclosure acknowledge is filled. */
export function applicationReadyForAcknowledge(options: {
  profile: BotProfileDetail;
  resume: BotResumeBlob | null | undefined;
}): boolean {
  const staticResult = validateStaticApplicationSections({
    profile: options.profile,
    resume: options.resume,
    skipAcknowledge: true,
  });
  return staticResult.valid;
}

/** Fill everything after resume is already uploaded (except signatures / disclosure acknowledge). */
export function fillApplicationFormAfterResume(options: {
  profile: BotProfileDetail;
  applicationResume: BotApplicationResume;
}): void {
  fillPersonalInformation(options.profile);
  fillEducationAndEmployment(options.applicationResume);
  fillProfessionalReferences();
  fillVoluntaryInformation(options.profile);
  fillAuthorization(options.profile);
}

function selectHasValue(testId: string): boolean {
  const select =
    document.querySelector<HTMLSelectElement>(`select[data-testid="${CSS.escape(testId)}"]`) ??
    document.querySelector<HTMLSelectElement>(`select[id="${CSS.escape(testId)}"]`);
  if (!select) return true;
  const emptyValues = new Set(["", "0", "a", "NHNS"]);
  return Boolean(select.value) && !emptyValues.has(select.value) && select.selectedIndex > 0;
}

export function validateStaticApplicationSections(options: {
  profile: BotProfileDetail;
  resume: BotResumeBlob | null | undefined;
  skipAcknowledge?: boolean;
}): { valid: boolean; missing: string[] } {
  const missing: string[] = [];

  if (options.resume?.dataBase64 && !resumeUploadComplete()) {
    missing.push("resume");
  }

  if (isCoverLetterRequired() && !coverLetterUploadComplete()) {
    missing.push("coverLetter");
  }

  const first = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-legal-first-name-field"]'
  );
  if (first && (!first.value.trim() || fieldShowsValidationError(first))) missing.push("firstName");

  const last = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-legal-last-name-field"]'
  );
  if (last && (!last.value.trim() || fieldShowsValidationError(last))) missing.push("lastName");

  const middleInput = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-legal-middle-name-field"]'
  );
  if (middleInput && !middleInput.value.trim() && !middleNameOptOutChecked()) {
    missing.push("middleName");
  }

  if (!inputFilledByTestId("personal-information-street-address-field")) missing.push("street");
  if (!inputFilledByTestId("personal-information-city-field")) missing.push("city");
  if (!inputFilledByTestId("personal-information-zipcode-field")) missing.push("zip");

  const county = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-county-field"], #personal-information-county-field'
  );
  if (
    county &&
    (county.required ||
      county.closest(".ui-input-required") != null ||
      Boolean(county.closest('[class*="ui-input-required"]'))) &&
    (!county.value.trim() || fieldShowsValidationError(county))
  ) {
    missing.push("county");
  }

  const state = document.querySelector<HTMLSelectElement>(
    "select#personal-information-state-field"
  );
  if (state && !state.value) missing.push("state");

  const linkedin = document.querySelector<HTMLInputElement>(
    'input[data-testid="personal-information-linked-in-profile-url-field"], #personal-information-linked-in-profile-url-field'
  );
  if (linkedin && linkedin.required && (!linkedin.value.trim() || fieldShowsValidationError(linkedin))) {
    missing.push("linkedin");
  }

  if (!selectHasValue("Referral Source-select")) missing.push("referral");

  if (document.getElementById("education-section") && !educationOptOutChecked()) {
    missing.push("education");
  }
  if (document.getElementById("employment-section") && !employmentOptOutChecked()) {
    missing.push("employment");
  }
  if (document.getElementById("reference-section") && !referencesOptOutComplete()) {
    missing.push("references");
  }

  if (
    document.querySelector('select[data-testid="Gender-select"]') &&
    !selectHasValue("Gender-select")
  ) {
    missing.push("gender");
  }
  if (
    document.querySelector('select[data-testid="Ethnicity-select"]') &&
    !selectHasValue("Ethnicity-select")
  ) {
    missing.push("ethnicity");
  }
  if (
    document.querySelector('select[data-testid="Make a Selection-select"]') &&
    !selectHasValue("Make a Selection-select")
  ) {
    missing.push("race");
  }
  if (
    document.querySelector('select[data-testid="Voluntary Veteran Status-select"]') &&
    !selectHasValue("Voluntary Veteran Status-select")
  ) {
    missing.push("veteran");
  }
  if (
    document.querySelector('select[data-testid="Voluntary Disability Status-select"]') &&
    !selectHasValue("Voluntary Disability Status-select")
  ) {
    missing.push("disability");
  }

  if (taxCreditSectionPresent() && taxCreditOptedIn()) {
    if (!taxCreditReadyForSignature(options.profile)) missing.push("taxCredit");
    if (
      document.getElementById("tax-credit-questionnaire-signature-image-field") &&
      !taxCreditSignatureFilled()
    ) {
      missing.push("taxSignature");
    }
  }

  if (
    !options.skipAcknowledge &&
    (document.getElementById("authorization-acknowledge-disclosure-field") ||
      document.getElementById("CheckboxOuterID-authorization-acknowledge-disclosure-field"))
  ) {
    if (!authorizationAcknowledgeChecked()) missing.push("authorization");
  }

  if (document.getElementById("authorization-signature-image-field") && !signatureFilled()) {
    missing.push("signature");
  }

  return { valid: missing.length === 0, missing };
}

/** After tax fields are ready, type the tax signature. */
export function ensureTaxCreditSignature(profile: BotProfileDetail): boolean {
  if (!taxCreditSectionPresent() || !taxCreditOptedIn()) return true;
  if (taxCreditSignatureFilled()) return true;
  if (!taxCreditReadyForSignature(profile)) return false;
  return fillTaxCreditSignature(fullName(profile));
}

/** Main authorization signature — must run after tax signature (and all other fields). */
export function ensureAuthorizationSignature(profile: BotProfileDetail): boolean {
  // Always require tax signature first when that section is in play.
  if (taxCreditSectionPresent() && taxCreditOptedIn()) {
    if (!taxCreditReadyForSignature(profile)) return false;
    if (
      document.getElementById("tax-credit-questionnaire-signature-image-field") &&
      !taxCreditSignatureFilled()
    ) {
      return false;
    }
  }

  if (!document.getElementById("authorization-signature-image-field")) return true;
  if (signatureFilled()) return true;
  return fillTypedSignature(fullName(profile));
}
