import {
  type BotFillResult,
  type BotFormField,
  type BotProfileDetail,
} from "../../types";
import { loadPageCoverLetter, loadPageResume } from "../../pageSession";
import {
  attachCoverLetterFile,
  attachResumeFile,
  attachResumeFileField,
  controlType,
  coverLetterUploaded,
  extractSelectOptions,
  fieldGroups,
  fillSelect,
  fillTextInput,
  getForm,
  groupControlId,
  groupIsFilled,
  isProfileGroup,
  normalizedLabel,
  resumeUploaded,
  sectionContextLabel,
} from "./dom";
import { buildProfileValuesById, FRESHTEAM_COVER_LETTER_FIELD } from "./profileMap";

const COVER_LETTER_FILE_DESCRIPTION =
  "Provide the full cover letter body as plain text (paragraphs separated by blank lines). It will be converted to PDF and uploaded.";

function fieldType(group: Element): BotFormField["type"] {
  const type = controlType(group);
  switch (type) {
    case "select":
      return "select";
    case "textarea":
      return "textarea";
    case "file":
    case "cover-letter":
    case "resume-file":
      return "file";
    default:
      return "text";
  }
}

function groupToField(group: Element): BotFormField {
  const type = controlType(group);
  const label = normalizedLabel(group);
  const controlId = groupControlId(group);
  const id =
    type === "cover-letter"
      ? FRESHTEAM_COVER_LETTER_FIELD
      : controlId || label;

  const section = sectionContextLabel(group);
  let description: string | undefined;
  if (type === "cover-letter") {
    description = COVER_LETTER_FILE_DESCRIPTION;
  } else if (section) {
    description = `Section: ${section}`;
  }

  return {
    id,
    label,
    type: fieldType(group),
    required: true,
    source: isProfileGroup(group) ? "profile" : "question",
    description,
  };
}

/** Extract ONLY required fields, classified as profile vs question. */
export async function extractForm(options: {
  loadSelectOptions?: boolean;
  onlyInvalid?: boolean;
} = {}): Promise<BotFormField[]> {
  const loadSelectOptions = options.loadSelectOptions !== false;
  const onlyInvalid = options.onlyInvalid === true;
  const form = getForm();
  if (!form) return [];

  const fields: BotFormField[] = [];
  for (const group of fieldGroups(form)) {
    if (onlyInvalid && groupIsFilled(group, form)) continue;

    const field = groupToField(group);

    if (field.type === "select" && loadSelectOptions) {
      const optionsList = extractSelectOptions(group);
      field.options = optionsList.length > 0 ? optionsList : undefined;
    }

    fields.push(field);
  }

  return fields;
}

function fieldValue(
  field: BotFormField,
  group: Element,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string | string[] {
  if (field.source === "profile") return profileValues[groupControlId(group)] ?? "";
  return answers[field.id] ?? "";
}

function fieldValueString(
  field: BotFormField,
  group: Element,
  profileValues: Record<string, string>,
  answers: Record<string, string | string[]>
): string {
  const value = fieldValue(field, group, profileValues, answers);
  return Array.isArray(value) ? value.join(", ") : value;
}

function findGroup(field: BotFormField): Element | null {
  const form = getForm();
  if (!form) return null;

  for (const group of fieldGroups(form)) {
    if (groupControlId(group) === field.id) return group;
  }

  for (const group of fieldGroups(form)) {
    if (normalizedLabel(group) === field.label) return group;
  }

  return null;
}

export async function fillForm(
  answers: Record<string, string | string[]>,
  profileDetail: BotProfileDetail,
  fields: BotFormField[]
): Promise<BotFillResult> {
  const filled: string[] = [];
  const missingRequired: string[] = [];
  const profileValues = buildProfileValuesById(profileDetail);
  const form = getForm();

  for (const field of fields) {
    const group = findGroup(field);
    if (!group) {
      if (field.required) missingRequired.push(field.id);
      continue;
    }

    try {
      if (field.id === FRESHTEAM_COVER_LETTER_FIELD || controlType(group) === "cover-letter") {
        if (form && coverLetterUploaded(form)) {
          filled.push(field.id);
          continue;
        }
        const blob = loadPageCoverLetter(field.id);
        if (
          blob?.dataBase64 &&
          attachCoverLetterFile(blob.dataBase64, blob.filename ?? "cover letter.pdf")
        ) {
          filled.push(field.id);
        } else if (field.required) {
          missingRequired.push(field.id);
        }
        continue;
      }

      if (field.type === "file") {
        const uploadType = controlType(group);
        const resume = loadPageResume();

        if (uploadType === "resume-file") {
          if (form && coverLetterUploaded(form)) {
            filled.push(field.id);
            continue;
          }
          if (
            resume?.dataBase64 &&
            attachResumeFileField(resume.dataBase64, resume.filename ?? "resume.pdf")
          ) {
            filled.push(field.id);
          } else if (field.required) {
            missingRequired.push(field.id);
          }
          continue;
        }

        if (form && resumeUploaded(form)) {
          filled.push(field.id);
          continue;
        }
        if (resume?.dataBase64 && attachResumeFile(resume.dataBase64, resume.filename ?? "resume.pdf")) {
          filled.push(field.id);
        } else if (field.required) missingRequired.push(field.id);
        continue;
      }

      if (field.type === "select") {
        const value = fieldValueString(field, group, profileValues, answers);
        const ok = value && fillSelect(group, value);
        if (ok) filled.push(field.id);
        else if (field.required) missingRequired.push(field.id);
        continue;
      }

      const value = fieldValueString(field, group, profileValues, answers);
      if (value && fillTextInput(group, value)) filled.push(field.id);
      else if (field.required) missingRequired.push(field.id);
    } catch (e) {
      if (field.required) missingRequired.push(field.id);
      console.warn(`[freshteam] fill failed for ${field.id}`, e);
    }
  }

  return { filled, missingRequired, valid: missingRequired.length === 0 };
}

export function validateForm(fields: BotFormField[]): { valid: boolean; missing: string[] } {
  if (fields.length === 0) return { valid: false, missing: [] };

  const form = getForm();
  if (!form) return { valid: false, missing: [] };

  const missing: string[] = [];
  for (const field of fields) {
    if (!field.required) continue;
    const group = findGroup(field);
    if (!group || !groupIsFilled(group, form)) missing.push(field.id);
  }

  return { valid: missing.length === 0, missing };
}
