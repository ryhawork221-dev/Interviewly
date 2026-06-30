import type { InterviewWorkflowStatus, ResumeData } from "@/types";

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
  coverLetter: string;
  interestStatement: string;
  status: string;
  bot: boolean;
  templateId?: string;
  createdAt: string;
  updatedAt: string;
  generationPrompt?: string;
  generationResponse?: string;
}

export interface ApplicationInterviewListRow {
  _id: string;
  associatedApplication: string;
  status: InterviewWorkflowStatus;
  interview?: { date?: string; time?: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ResumeTemplateOption {
  _id: string;
  name: string;
  template: string;
}
