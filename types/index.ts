import { ObjectId } from "mongodb";

// Profile
export interface ProfileInfo {
  name: string;
  title: string;
  location: string;
  email: string;
  phone: string;
  linkedin: string;
}

export interface SkillCategory {
  category: string;
  skills: string[];
}

export interface EducationItem {
  degree: string;
  school: string;
  startDate: string;
  endDate: string;
  summary: string;
}

export interface ExperienceItem {
  title: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  descriptionLines: string[];
}

export interface CertificationItem {
  name: string;
  issuer: string;
  date: string;
  summary: string;
}

export interface ProfileData {
  info: ProfileInfo;
  summary: string;
  skills: SkillCategory[];
  education: EducationItem[];
  experience: ExperienceItem[];
  certifications: CertificationItem[];
}

export interface Profile {
  _id: ObjectId;
  profile: ProfileData;
  /** Optional URL (e.g. portfolio) shown as the profile name link in tables. */
  detailLink?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Resume (used in applications - education has optional major)
export interface ResumeEducationItem extends EducationItem {
  major?: string;
}

export interface ProjectItem {
  name: string;
  descriptionLines: string[];
  technologies: string[];
  context: string;
}

export interface ResumeData {
  info: ProfileInfo;
  summary: string;
  skills: SkillCategory[];
  education: ResumeEducationItem[];
  experience: ExperienceItem[];
  certifications: CertificationItem[];
  projects: ProjectItem[];
}

// Prompt
export interface PromptDoc {
  _id?: ObjectId;
  name: string;
  prompt: string;
  createdAt: Date;
  updatedAt: Date;
  default?: boolean;
}

// Template
export interface TemplateDoc {
  _id?: ObjectId;
  name: string;
  template: string;
  createdAt: Date;
  updatedAt: Date;
}

// User
export interface UserDoc {
  _id?: ObjectId;
  email: string;
  password: string;
  accessibleProfiles: ObjectId[];
  accessibleTemplates: ObjectId[];
  accessibleInterviewers: ObjectId[];
  banned: boolean;
  isAdmin: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Hiring pipeline stage (stored as `status` in Mongo; API also exposes `stage`). */
export const APPLICATION_STAGES = [
  "applying",
  "applied",
  "intro_interview",
  "tech_interview",
  "background_check",
  "offer",
] as const;

export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

/** @deprecated Use ApplicationStage — alias for pipeline stage */
export type ApplicationStatus = ApplicationStage;

/** @deprecated Use APPLICATION_STAGES */
export const APPLICATION_STATUSES = APPLICATION_STAGES;

export const APPLICATION_STAGE_LABELS: Record<ApplicationStage, string> = {
  applying: "Applying",
  applied: "Applied",
  intro_interview: "Intro",
  tech_interview: "Tech",
  background_check: "Check",
  offer: "Offer",
};

/** @deprecated Use applicationStageLabel */
export const APPLICATION_STATUS_LABELS = APPLICATION_STAGE_LABELS;

/** Intro interview and later — used to split “early” vs “in process” in charts. */
export const APPLICATION_ADVANCED_PIPELINE_STATUSES: readonly ApplicationStage[] = [
  "intro_interview",
  "tech_interview",
  "background_check",
  "offer",
];

export function applicationStageLabel(stage: string): string {
  const labels = APPLICATION_STAGE_LABELS as Record<string, string>;
  return labels[stage] ?? stage;
}

/** @deprecated Use applicationStageLabel */
export function applicationStatusLabel(stage: string): string {
  return applicationStageLabel(stage);
}

/** Interview workflow (separate from hiring stage). */
export const INTERVIEW_WORKFLOW_STATUSES = [
  "scheduling",
  "scheduled",
  "waiting_feedback",
  "failed",
  "pass",
  /** Prior row kept with full details; new scheduling row continues the process. */
  "rescheduled",
  "canceled",
] as const;

export type InterviewWorkflowStatus = (typeof INTERVIEW_WORKFLOW_STATUSES)[number];

export const INTERVIEW_WORKFLOW_LABELS: Record<InterviewWorkflowStatus, string> = {
  scheduling: "Scheduling",
  scheduled: "Scheduled",
  waiting_feedback: "Waiting feedback",
  failed: "Failed",
  pass: "Pass",
  rescheduled: "Rescheduled",
  canceled: "Canceled",
};

/** Shown on Interviews page (excludes scheduling). Includes record-only statuses for calendar/history. */
export const INTERVIEW_TAB_STATUSES: readonly InterviewWorkflowStatus[] = [
  "scheduled",
  "waiting_feedback",
  "failed",
  "pass",
  "rescheduled",
  "canceled",
];

/** Per-interviewer dashboard columns (scheduling and unknown → otherWorkflow). */
export const DASHBOARD_INTERVIEW_WORKFLOW_STATUSES = [
  "pass",
  "failed",
  "waiting_feedback",
  "scheduled",
  "rescheduled",
  "canceled",
] as const;

export type DashboardInterviewWorkflowStatus =
  (typeof DASHBOARD_INTERVIEW_WORKFLOW_STATUSES)[number];

/** Interview already took place (outcome recorded). Used for round tallies. */
export const CONDUCTED_INTERVIEW_STATUSES = [
  "pass",
  "failed",
  "waiting_feedback",
] as const satisfies readonly InterviewWorkflowStatus[];

export type ConductedInterviewStatus = (typeof CONDUCTED_INTERVIEW_STATUSES)[number];

export const INTERVIEW_TIMING_FILTERS = ["both", "past", "upcoming"] as const;
export type InterviewTimingFilter = (typeof INTERVIEW_TIMING_FILTERS)[number];

export const INTERVIEW_TIMING_FILTER_LABELS: Record<InterviewTimingFilter, string> = {
  both: "All dates",
  past: "Past",
  upcoming: "Upcoming",
};

export const SCHEDULE_QUEUE_MODES = ["todo", "waiting"] as const;
export type ScheduleQueueMode = (typeof SCHEDULE_QUEUE_MODES)[number];

export const SCHEDULE_QUEUE_LABELS: Record<ScheduleQueueMode, string> = {
  todo: "TODO",
  waiting: "Waiting",
};

export const INTERVIEW_PLATFORMS = ["video", "phone"] as const;
export type InterviewPlatform = (typeof INTERVIEW_PLATFORMS)[number];

export const INTERVIEW_PLATFORM_LABELS: Record<InterviewPlatform, string> = {
  video: "Video",
  phone: "Phone",
};

export interface InterviewDetails {
  date?: string;
  time?: string;
  durationMinutes?: number;
  /** Interviewer document id (from admin Interviewer management). */
  interviewerId?: string;
  /** @deprecated Use interviewerId */
  who?: string;
  platform?: InterviewPlatform | string;
  round?: number | string;
  note?: string;
  /** Markdown notes for this interview (prep, links, agenda). */
  description?: string;
  /** Set when this snapshot was moved to `interviewHistory` (ISO string). */
  archivedAt?: string;
}

export interface InterviewerDoc {
  _id: ObjectId;
  name: string;
  email: string;
  location: string;
  linkedin: string;
  phone: string;
  createdAt: Date;
  updatedAt: Date;
}

// Application
export interface AssociatedJob {
  company: string;
  aboutCompany: string;
  title: string;
  description: string;
  link: string;
}

export interface ApplicationDoc {
  _id: ObjectId;
  associatedProfile: ObjectId;
  associatedJob: AssociatedJob;
  resume: ResumeData;
  coverLetter: string;
  interestStatement: string;
  createdAt: Date;
  updatedAt: Date;
  /** Final prompt sent to AI (system + user) when generating this application */
  generationPrompt?: string;
  /** Raw AI response (JSON string) when generating this application */
  generationResponse?: string;
}

/** One interview round / workflow row; links to an application. */
export interface InterviewDoc {
  _id: ObjectId;
  associatedApplication: ObjectId;
  associatedProfile: ObjectId;
  /** Hiring pipeline stage for this round (same values as former application stage). */
  stage: ApplicationStage;
  status: InterviewWorkflowStatus;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview?: InterviewDetails;
  interviewHistory?: InterviewDetails[];
  /** When this row was superseded by a new scheduling row via Reschedule. */
  rescheduledToInterviewId?: ObjectId;
  /** Set when migrated from legacy embedded application interview fields. */
  legacyFromApplication?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// For Handlebars - flattened resume for template (optional sections)
export interface ResumeTemplateData {
  info: ProfileInfo;
  summary?: string;
  skills?: SkillCategory[];
  education?: ResumeEducationItem[];
  experience?: ExperienceItem[];
  certifications?: CertificationItem[];
  projects?: ProjectItem[];
}
