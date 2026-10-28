import type { InterviewWorkflowStatus, ResumeData } from "@/types";

export interface ApplicationQuestionDetail {
  question: string;
  answer: string | string[] | number | boolean | null;
  type: string;
  required: boolean;
}

export interface ApplicationDetailModel {
  _id: string;
  associatedProfile: string;
  associatedJob: {
    company: string;
    aboutCompany: string;
    title: string;
    description: string;
    link: string;
  };
  resume: ResumeData;
  status: string;
  bot: boolean;
  templateId?: string;
  questions?: ApplicationQuestionDetail[] | null;
  coverLetter?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationInterviewListRow {
  _id: string;
  associatedApplication: string;
  associatedProfile?: string;
  associatedJob?: { company: string; title: string; link: string } | null;
  status: InterviewWorkflowStatus;
  interview?: {
    date?: string;
    time?: string;
    durationMinutes?: number | null | string;
    intervieweeId?: string;
    who?: string;
    platform?: string;
    round?: number | string | null;
    note?: string;
    description?: string;
  } | null;
  recordings?: string[] | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ResumeTemplateOption {
  _id: string;
  name: string;
  template: string;
  default?: boolean;
}
