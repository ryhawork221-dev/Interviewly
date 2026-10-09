// Shared bot-apply types. This module must stay DOM-free and chrome-free so it
// can be imported by both the content script and the side-panel coordinator.

export interface BotExperienceItem {
  title?: string;
  company?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  descriptionLines?: string[];
}

export interface BotEducationItem {
  degree?: string;
  major?: string;
  school?: string;
  startDate?: string;
  endDate?: string;
}

/** Profile contact details used to auto-fill identity fields. */
export interface BotProfileReference {
  name?: string;
  title?: string;
  company?: string;
  email?: string;
  phone?: string;
  type?: string;
  relationship?: string;
  linkedin?: string;
}

export interface BotProfileDetail {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  county?: string;
  phone?: string;
  email?: string;
  linkedin?: string;
  linkedinT?: string;
  github?: string;
  website?: string;
  references?: BotProfileReference[];
}

/** Tailored resume content from the application record. */
export interface BotApplicationResume {
  summary?: string;
  experience?: BotExperienceItem[];
  education?: BotEducationItem[];
}

/** Resume bytes passed from the side panel on botStart. */
export interface BotResumeBlob {
  dataBase64: string;
  filename: string;
}

/** Everything the content script needs to run autonomously after botStart. */
export interface BotStartConfig {
  applicationId: string;
  qaPath: string;
  profileDetail: BotProfileDetail;
  applicationResume: BotApplicationResume;
  resume: BotResumeBlob;
}

/**
 * Well-known scenes every scenario must be able to report. Scenarios may return
 * additional scenario-specific scene names (e.g. "form", "eeoc", "review").
 */
export const DEFAULT_SCENES = {
  unreachable: "unreachable",
  closed: "closed",
  success: "success",
  unknown: "unknown",
} as const;

export type DefaultScene = (typeof DEFAULT_SCENES)[keyof typeof DEFAULT_SCENES];
export type Scene = DefaultScene | (string & {});

export type BotFieldSource = "profile" | "question";

export type BotFieldType =
  | "text"
  | "textarea"
  | "select"
  | "radio"
  | "checkbox"
  | "multiselect"
  | "file"
  | "date"
  | "url"
  | "email"
  | "tel"
  | "number"
  | "unknown";

export interface BotFormField {
  id: string;
  label: string;
  /** Extra question context shown below the label (e.g. Ashby description text). */
  description?: string;
  type: BotFieldType;
  required: boolean;
  options?: string[];
  source: BotFieldSource;
  /** HTML maxlength for text/textarea inputs, when present. */
  maxLength?: number;
}

export interface BotFillResult {
  filled: string[];
  missingRequired: string[];
  valid: boolean;
  error?: string;
}

// --- message protocol -------------------------------------------------------

/** Side panel -> content script. */
export type BotContentMessage =
  | { action: "botStart"; config: BotStartConfig }
  | { action: "botStop" };

export type BotContentResponse = { ok: true } | { ok: false; error: string };

/** Content script -> side panel (API / ChatGPT gateway). */
export type BotCoordinatorRequest =
  | { action: "botRequestAnswers"; applicationId: string; questions: string }
  | {
      action: "botRequestGreenhouseCode";
      applicationId: string;
      email: string;
    }
  | {
      action: "botRequestWorkdayVerificationLink";
      applicationId: string;
      email: string;
    }
  | {
      action: "botRequestWorkdayPasswordResetLink";
      applicationId: string;
      email: string;
    }
  | {
      action: "botRequestPaycomPasswordResetLink";
      applicationId: string;
      email: string;
    }
  | {
      action: "botRequestAdpVerificationCode";
      applicationId: string;
      email: string;
    }
  | {
      action: "botOpenTabUntilLoadedAndClose";
      url: string;
      settleMs?: number;
    }
  | {
      action: "botDispatchRealMouseClick";
      clientX: number;
      clientY: number;
    }
  | {
      action: "botDispatchRealTyping";
      segments: { clientX: number; clientY: number; text: string }[];
      pressTabAfter?: boolean;
      pressEnterAfter?: boolean;
    }
  | {
      action: "botDone";
      applicationId: string;
      reason: "success" | "closed" | "stopped" | "withheld" | "error";
      error?: string;
      questions?: {
        question: string;
        answer: string | string[];
        type: string;
        required: boolean;
      }[];
      coverLetter?: string;
    };

export interface BotAnswersResponse {
  ok: boolean;
  answers?: Record<string, string | string[]>;
  /** PDF blobs for file-type question answers (field id → blob). */
  coverLetterBlobs?: Record<string, BotResumeBlob>;
  error?: string;
}

export interface BotGreenhouseCodeResponse {
  ok: boolean;
  code?: string | null;
  error?: string;
}

export interface BotWorkdayVerificationLinkResponse {
  ok: boolean;
  link?: string | null;
  error?: string;
}

export interface BotWorkdayPasswordResetLinkResponse {
  ok: boolean;
  link?: string | null;
  error?: string;
}

export interface BotPaycomPasswordResetLinkResponse {
  ok: boolean;
  link?: string | null;
  error?: string;
}

export interface BotAdpVerificationCodeResponse {
  ok: boolean;
  code?: string | null;
  error?: string;
}
