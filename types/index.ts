import { ObjectId } from "mongodb";

export const USER_ROLES = ["admin", "bidder", "interviewee"] as const;
export type UserRole = (typeof USER_ROLES)[number];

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

/** Nested role under a company Experience (multi-position tenure). */
export interface ExperiencePosition {
  title: string;
  startDate: string;
  endDate: string;
  descriptionLines: string[];
}

/**
 * Work experience at a company.
 * Single-position: use company-level descriptionLines (no positions).
 * Multi-position: use positions[]; omit company-level descriptionLines.
 * Parent title should match the most recent position when positions are present.
 */
export interface ExperienceItem {
  title: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  /** Present for single-position experiences; omit when using positions. */
  descriptionLines?: string[];
  /** Nested roles at the same company (reverse-chronological preferred). */
  positions?: ExperiencePosition[];
}

export interface CertificationItem {
  name: string;
  issuer: string;
  date: string;
  summary: string;
}

export interface ProfileReference {
  name: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  /** e.g. professional, personal */
  type: string;
  relationship: string;
  linkedin: string;
}

export interface ProfileDetailData {
  firstName: string;
  middleName?: string;
  lastName: string;
  addressLine1: string;
  city: string;
  state: string;
  zipCode: string;
  county: string;
  phone: string;
  email: string;
  linkedin?: string;
  linkedinT?: string;
  github?: string;
  website?: string;
  references?: ProfileReference[];
  /** Calendar / UI accent as `#RRGGBB`. */
  color?: string;
}

export interface ProfileData {
  info: ProfileInfo;
  summary: string;
  skills: SkillCategory[];
  education: ResumeEducationItem[];
  experience: ExperienceItem[];
  certifications: CertificationItem[];
}

export interface Profile {
  _id: ObjectId;
  profile: ProfileData;
  detail?: ProfileDetailData;
  /** Resume template used for new applications on this profile. */
  templateId?: ObjectId;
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
  default?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// User
export interface UserDoc {
  _id?: ObjectId;
  email: string;
  password: string;
  /** Display name when this user is an interviewee / assignee. */
  name?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
  /** Public URL path under `/uploads/avatars/…`, or null/undefined for default. */
  avatar?: string | null;
  accessibleProfiles: ObjectId[];
  /** User ObjectIds this account may assign/view as interviewees. Empty for bidders; otherwise includes self. */
  accessibleInterviewees: ObjectId[];
  banned: boolean;
  /**
   * Incremented to invalidate outstanding JWT logins (password change or ban).
   * Missing on older accounts; treated as 0.
   */
  sessionVersion?: number;
  /** Account role. */
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

/** Application status — where the application sits in the user's own pipeline. */
export const APPLICATION_STATUSES = [
  "applying",
  "processing",
  "applied",
  "withheld",
  "accepted",
  "declined",
  "cancelled",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Default status for a freshly created application. */
export const DEFAULT_APPLICATION_STATUS: ApplicationStatus = "applying";

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  applying: "Applying",
  processing: "Processing",
  applied: "Applied",
  withheld: "Withheld",
  accepted: "Accepted",
  declined: "Declined",
  cancelled: "Cancelled",
};

export function applicationStatusLabel(status: string): string {
  const labels = APPLICATION_STATUS_LABELS as Record<string, string>;
  return labels[status] ?? status;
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

/** Per-interviewee dashboard columns (scheduling and unknown → otherWorkflow). */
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
  /** Interviewee user id (`users` collection). */
  intervieweeId?: string;
  /** @deprecated Use intervieweeId */
  who?: string;
  platform?: InterviewPlatform | string;
  round?: number | string;
  note?: string;
  /** Markdown notes for this interview (prep, links, agenda). */
  description?: string;
  /** Set when this snapshot was moved to `interviewHistory` (ISO string). */
  archivedAt?: string;
}

export interface IntervieweeDoc {
  /** @deprecated Interviewees live on `users`. Kept for typing legacy reads. */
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
  /** Original employer/ATS job post URL (may differ from aggregator link). */
  originalLink?: string;
}

/** Screening question + ChatGPT answer saved when a bot application is marked applied. */
export interface ApplicationQuestion {
  question: string;
  answer: string | string[] | number | boolean | null;
  type: string;
  required: boolean;
}

export interface ApplicationDoc {
  _id: ObjectId;
  associatedProfile: ObjectId;
  associatedJob: AssociatedJob;
  /** Resume template copied from the profile when this application was created. */
  templateId?: ObjectId;
  resume: ResumeData;
  /** Where the application sits in the user's pipeline. */
  status: ApplicationStatus;
  /** Whether this application was created by the bot/automation. */
  bot: boolean;
  /** User who marked a non-bot application as applied. */
  bidder?: ObjectId;
  /** ChatGPT-generated screening Q&A from full bot apply. */
  questions?: ApplicationQuestion[];
  /** Cover letter text when a file-type screening question was answered. */
  coverLetter?: string;
  /** Set/updated when status is marked applied. */
  appliedAt?: Date;
  /** Set/updated when status is marked accepted. */
  acceptedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Timestamp fields to set when an application is marked applied or accepted. */
export function applicationStatusTimestamps(
  status: ApplicationStatus,
  now: Date = new Date()
): { appliedAt?: Date; acceptedAt?: Date } {
  if (status === "applied") return { appliedAt: now };
  if (status === "accepted") return { acceptedAt: now };
  return {};
}

/** One interview round / workflow row; links to an application. */
export interface InterviewDoc {
  _id: ObjectId;
  associatedApplication: ObjectId;
  associatedProfile: ObjectId;
  status: InterviewWorkflowStatus;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview?: InterviewDetails;
  interviewHistory?: InterviewDetails[];
  /** Stored recording filenames (video and audio) for this interview. */
  recordings?: string[];
  /** When this row was superseded by a new scheduling row via Reschedule. */
  rescheduledToInterviewId?: ObjectId;
  /** Set when migrated from legacy embedded application interview fields. */
  legacyFromApplication?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const TASK_TYPES = ["assessment", "async_interview", "other"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  assessment: "Assessment",
  async_interview: "Async interview",
  other: "Other",
};

export const TASK_STATUSES = ["pending", "submitted", "passed", "failed", "overdue"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: "Pending",
  submitted: "Submitted",
  passed: "Passed",
  failed: "Failed",
  overdue: "Overdue",
};

/** Work item, optionally tied to an application (assessment, async interview, or other). */
export interface TaskDoc {
  _id: ObjectId;
  associatedApplication?: ObjectId | null;
  associatedProfile?: ObjectId | null;
  /** Calendar day `yyyy-MM-dd` in the app timezone. Empty means no deadline. */
  deadline?: string | null;
  type: TaskType;
  /** User responsible for the task (`users` collection). */
  assigneeId?: ObjectId | null;
  status: TaskStatus;
  description: string;
  createdAt: Date;
  updatedAt: Date;
  submittedAt?: Date | null;
  passedAt?: Date | null;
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
