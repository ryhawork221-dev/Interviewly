import { type BotFillResult, type BotFormField, type BotProfileDetail } from "../../types";
import { loadPageApplicationResume, loadPageResume } from "../../pageSession";
import {
  attachResumeFile,
  checkConsent,
  consentIsChecked,
  experienceSectionComplete,
  educationSectionComplete,
  fieldIsFilled,
  fillEducationEntry,
  fillExperienceEntry,
  fillProfileField,
  getRequiredFormFieldIds,
  hasConsentSection,
  resumeUploadComplete,
} from "./dom";
import {
  buildProfileValuesById,
  isConsentFieldId,
  isCurrentRole,
  isProfileFieldId,
  isSectionFieldId,
  primaryEducation,
  primaryExperience,
  profileFieldLabel,
  SMARTRECRUITERS_CONSENT_FIELDS,
  SMARTRECRUITERS_PROFILE_FIELDS,
  SMARTRECRUITERS_SECTION_FIELDS,
  toIsoDate,
} from "./profileMap";

/** Extract required personal-info fields for the Easy Apply form. */
export function extractForm(options: { onlyInvalid?: boolean } = {}): BotFormField[] {
  const onlyInvalid = options.onlyInvalid === true;
  const fields: BotFormField[] = [];

  for (const id of getRequiredFormFieldIds()) {
    if (onlyInvalid && fieldIsFilled(id)) continue;

    fields.push({
      id,
      label: profileFieldLabel(id),
      type:
        id === SMARTRECRUITERS_PROFILE_FIELDS.resume
          ? "file"
          : isSectionFieldId(id)
            ? "unknown"
            : "text",
      required: true,
      source: "profile",
    });
  }

  // Only include consent when the real consent UI is present (bare <oc-consent>
  // shells are common and must not block validation).
  if (hasConsentSection() && (!onlyInvalid || !consentIsChecked())) {
    fields.push({
      id: SMARTRECRUITERS_CONSENT_FIELDS.consent,
      label: "Consent",
      type: "checkbox",
      required: true,
      source: "profile",
    });
  }

  return fields;
}

export async function fillForm(
  _answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const profileValues = buildProfileValuesById(profileDetail);
  const applicationResume = loadPageApplicationResume() ?? {};

  for (const field of fields) {
    try {
      if (isConsentFieldId(field.id)) {
        const ok = checkConsent();
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.id === SMARTRECRUITERS_PROFILE_FIELDS.resume) {
        if (resumeUploadComplete()) {
          filled.push(field.id);
        } else {
          const resume = loadPageResume();
          if (resume?.dataBase64 && (await attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf"))) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
        }
        continue;
      }

      if (field.source === "profile" && isProfileFieldId(field.id)) {
        const value = profileValues[field.id] ?? "";
        const ok =
          field.id === SMARTRECRUITERS_PROFILE_FIELDS.city
            ? await fillProfileField(field.id, value, profileDetail)
            : value
              ? await fillProfileField(field.id, value)
              : false;
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile" && field.id === SMARTRECRUITERS_SECTION_FIELDS.experience) {
        const exp = primaryExperience(applicationResume);
        if (!exp) {
          if (field.required) missingRequired.push(field.id);
          continue;
        }
        const current = isCurrentRole(exp.endDate);
        const ok = await fillExperienceEntry({
          title: exp.title,
          company: exp.company,
          location: exp.location,
          startDate: toIsoDate(exp.startDate),
          endDate: current ? undefined : toIsoDate(exp.endDate),
          descriptionLines: exp.descriptionLines,
          current,
        });
        if (ok || experienceSectionComplete()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.source === "profile" && field.id === SMARTRECRUITERS_SECTION_FIELDS.education) {
        const edu = primaryEducation(applicationResume);
        if (!edu) {
          if (field.required) missingRequired.push(field.id);
          continue;
        }
        const ok = await fillEducationEntry({
          school: edu.school,
          major: edu.major,
          degree: edu.degree,
          startDate: toIsoDate(edu.startDate),
          endDate: toIsoDate(edu.endDate),
        });
        if (ok || educationSectionComplete()) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[smartrecruiters] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;

    if (isConsentFieldId(field.id)) {
      if (!consentIsChecked()) missing.push(field.id);
      continue;
    }

    if (!fieldIsFilled(field.id)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
