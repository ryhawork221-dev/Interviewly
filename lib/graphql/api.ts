"use client";

import {
  ApolloClient,
  HttpLink,
  InMemoryCache,
  gql,
  type DocumentNode,
  type FetchPolicy,
} from "@apollo/client";

export const apolloClient = new ApolloClient({
  link: new HttpLink({ uri: "/api/graphql", credentials: "include" }),
  cache: new InMemoryCache({
    typePolicies: {
      Profile: { keyFields: ["_id"] },
      Template: { keyFields: ["_id"] },
      Prompt: { keyFields: ["_id"] },
      Interviewee: { keyFields: ["_id"] },
      User: { keyFields: ["_id"] },
      Application: { keyFields: ["_id"] },
      Task: { keyFields: ["_id"] },
    },
  }),
});

const RESUME_FIELDS = `
  info {
    name
    title
    location
    email
    phone
    linkedin
  }
  summary
  skills {
    category
    skills
  }
  education {
    degree
    major
    school
    startDate
    endDate
  }
  experience {
    title
    company
    startDate
    endDate
    location
    descriptionLines
  }
  certifications {
    name
    issuer
    date
  }
`;

const APPLICATION_FIELDS = `
  _id
  associatedProfile
  associatedJob {
    company
    aboutCompany
    title
    description
    link
    originalLink
  }
  resume {
    ${RESUME_FIELDS}
  }
  createdAt
  updatedAt
  appliedAt
  acceptedAt
  status
  bot
  templateId
  schedulingInterviewId
  questions {
    question
    answer
    type
    required
  }
  coverLetter
`;

const APPLICATION_LIST_FIELDS = `
  _id
  associatedProfile
  associatedJob {
    company
    title
    link
  }
  createdAt
  updatedAt
  appliedAt
  acceptedAt
  status
  bot
  schedulingInterviewId
`;

async function runQuery<T>(
  query: DocumentNode,
  variables?: Record<string, unknown>,
  fetchPolicy: FetchPolicy = "network-only"
): Promise<T> {
  const res = await apolloClient.query<T>({ query, variables, fetchPolicy });
  return res.data as T;
}

async function runMutation<T>(
  mutation: DocumentNode,
  variables?: Record<string, unknown>
): Promise<T> {
  const res = await apolloClient.mutate<T>({ mutation, variables });
  return res.data as T;
}

// ----- Profiles -----

const PROFILE_DETAIL_FIELDS = `
  firstName
  middleName
  lastName
  addressLine1
  city
  state
  zipCode
  county
  phone
  email
  linkedin
  linkedinT
  github
  website
  references {
    name
    title
    company
    email
    phone
    type
    relationship
    linkedin
  }
  color
`;

const PROFILE_FIELDS = `
  _id
  profile {
    ${RESUME_FIELDS}
  }
  detail {
    ${PROFILE_DETAIL_FIELDS}
  }
  detailLink
  templateId
  createdAt
  updatedAt
`;

export interface ProfileOption {
  _id: string;
  detailLink?: string;
  profileName: string;
  color?: string;
  templateId?: string;
}

const PROFILE_OPTIONS = gql`
  query ProfileOptions {
    profiles {
      _id
      detailLink
      detail {
        firstName
        lastName
        color
      }
      templateId
    }
  }
`;

/** Compact profile selector data (id + display name + link only). */
export async function loadProfileOptions(): Promise<ProfileOption[]> {
  const data = await runQuery<{
    profiles: {
      _id: string;
      detailLink?: string | null;
      detail?: {
        firstName?: string;
        lastName?: string;
        color?: string | null;
      } | null;
      templateId?: string | null;
    }[];
  }>(PROFILE_OPTIONS, undefined, "cache-first");
  return data.profiles.map((p) => ({
    _id: p._id,
    detailLink: p.detailLink?.trim() ?? "",
    profileName: [p.detail?.firstName, p.detail?.lastName].filter(Boolean).join(" ").trim(),
    color: p.detail?.color?.trim() || undefined,
    templateId: p.templateId ?? undefined,
  }));
}

/** Profiles with detail + timestamps for the admin management table. */
export async function loadProfilesAdmin() {
  const data = await runQuery<{
    profiles: {
      _id: string;
      detailLink?: string | null;
      detail?: {
        firstName?: string;
        lastName?: string;
        city?: string;
        state?: string;
        phone?: string;
        email?: string;
        linkedin?: string | null;
        linkedinT?: string | null;
        color?: string | null;
      } | null;
      templateId?: string | null;
      createdAt: string;
      updatedAt: string;
    }[];
  }>(
    gql`
      query ProfilesAdmin {
        profiles {
          _id
          detailLink
          detail {
            ${PROFILE_DETAIL_FIELDS}
          }
          templateId
          createdAt
          updatedAt
        }
      }
    `
  );
  return data.profiles;
}

const PROFILE_FULL = gql`
  query Profile($id: ID!) {
    profile(id: $id) {
      ${PROFILE_FIELDS}
    }
  }
`;

export async function loadProfile(id: string) {
  const data = await runQuery<{
    profile: {
      _id: string;
      profile: Record<string, unknown>;
      detail?: Record<string, unknown> | null;
      detailLink?: string | null;
      templateId?: string | null;
      createdAt: string;
      updatedAt: string;
    } | null;
  }>(PROFILE_FULL, { id });
  return data.profile;
}

export async function createProfile(input: {
  profile?: unknown;
  detail?: unknown;
  detailLink?: string | null;
  templateId?: string | null;
}) {
  const data = await runMutation<{ createProfile: { id: string } }>(
    gql`
      mutation CreateProfile($profile: JSON, $detail: JSON, $detailLink: String, $templateId: ID) {
        createProfile(profile: $profile, detail: $detail, detailLink: $detailLink, templateId: $templateId) {
          id
        }
      }
    `,
    input
  );
  return data.createProfile;
}

export async function updateProfile(input: {
  id: string;
  profile?: unknown;
  detail?: unknown;
  detailLink?: string | null;
  templateId?: string | null;
}) {
  await runMutation(
    gql`
      mutation UpdateProfile($id: ID!, $profile: JSON, $detail: JSON, $detailLink: String, $templateId: ID) {
        updateProfile(id: $id, profile: $profile, detail: $detail, detailLink: $detailLink, templateId: $templateId) {
          ok
        }
      }
    `,
    input
  );
}

export async function deleteProfile(id: string) {
  await runMutation(
    gql`
      mutation DeleteProfile($id: ID!) {
        deleteProfile(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

// ----- Templates -----

export interface TemplateOption {
  _id: string;
  name: string;
}

const TEMPLATE_OPTIONS = gql`
  query TemplateOptions {
    templates {
      _id
      name
    }
  }
`;

/** Compact template selector data (id + name only). */
export async function loadTemplateOptions(): Promise<TemplateOption[]> {
  const data = await runQuery<{ templates: TemplateOption[] }>(
    TEMPLATE_OPTIONS,
    undefined,
    "cache-first"
  );
  return data.templates;
}

const TEMPLATES_WITH_CONTENT = gql`
  query TemplatesWithContent {
    templates {
      _id
      name
      template
      default
    }
  }
`;

/** Templates including HTML body — only for live preview / PDF rendering pages. */
export async function loadTemplatesWithContent(): Promise<
  { _id: string; name: string; template: string; default?: boolean }[]
> {
  const data = await runQuery<{
    templates: { _id: string; name: string; template: string; default?: boolean }[];
  }>(TEMPLATES_WITH_CONTENT, undefined, "cache-first");
  return data.templates;
}

/** Templates with timestamps for the admin management table. */
export async function loadTemplatesAdmin() {
  const data = await runQuery<{
    templates: {
      _id: string;
      name: string;
      default?: boolean;
      createdAt: string;
      updatedAt: string;
    }[];
  }>(
    gql`
      query TemplatesAdmin {
        templates {
          _id
          name
          default
          createdAt
          updatedAt
        }
      }
    `
  );
  return data.templates;
}

export async function loadTemplate(id: string) {
  const data = await runQuery<{
    template: {
      _id: string;
      name: string;
      template: string;
      createdAt: string;
      updatedAt: string;
    } | null;
  }>(
    gql`
      query Template($id: ID!) {
        template(id: $id) {
          _id
          name
          template
          createdAt
          updatedAt
        }
      }
    `,
    { id }
  );
  return data.template;
}

export async function createTemplate(input: { name?: string; template?: string; default?: boolean }) {
  const data = await runMutation<{ createTemplate: { id: string } }>(
    gql`
      mutation CreateTemplate($name: String, $template: String, $default: Boolean) {
        createTemplate(name: $name, template: $template, default: $default) {
          id
        }
      }
    `,
    input
  );
  return data.createTemplate;
}

export async function updateTemplate(input: {
  id: string;
  name?: string;
  template?: string;
  default?: boolean;
}) {
  await runMutation(
    gql`
      mutation UpdateTemplate($id: ID!, $name: String, $template: String, $default: Boolean) {
        updateTemplate(id: $id, name: $name, template: $template, default: $default) {
          ok
        }
      }
    `,
    input
  );
}

export async function deleteTemplate(id: string) {
  await runMutation(
    gql`
      mutation DeleteTemplate($id: ID!) {
        deleteTemplate(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

// ----- Prompts -----

export async function loadPrompts() {
  const data = await runQuery<{
    prompts: {
      _id: string;
      name: string;
      prompt: string;
      createdAt: string;
      updatedAt: string;
    }[];
  }>(
    gql`
      query Prompts {
        prompts {
          _id
          name
          prompt
          createdAt
          updatedAt
        }
      }
    `
  );
  return data.prompts;
}

export async function loadPrompt(id: string) {
  const data = await runQuery<{
    prompt: { _id: string; name: string; prompt: string } | null;
  }>(
    gql`
      query Prompt($id: ID!) {
        prompt(id: $id) {
          _id
          name
          prompt
        }
      }
    `,
    { id }
  );
  return data.prompt;
}

export async function createPrompt(input: { name?: string; prompt?: string }) {
  const data = await runMutation<{ createPrompt: { id: string } }>(
    gql`
      mutation CreatePrompt($name: String, $prompt: String) {
        createPrompt(name: $name, prompt: $prompt) {
          id
        }
      }
    `,
    input
  );
  return data.createPrompt;
}

export async function updatePrompt(input: {
  id: string;
  name?: string;
  prompt?: string;
}) {
  await runMutation(
    gql`
      mutation UpdatePrompt($id: ID!, $name: String, $prompt: String) {
        updatePrompt(id: $id, name: $name, prompt: $prompt) {
          ok
        }
      }
    `,
    input
  );
}

export async function deletePrompt(id: string) {
  await runMutation(
    gql`
      mutation DeletePrompt($id: ID!) {
        deletePrompt(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

// ----- Interviewees -----

export interface IntervieweeFull {
  _id: string;
  name: string;
  email: string;
  location: string;
  linkedin: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

export async function loadIntervieweeOptions() {
  const data = await runQuery<{
    interviewees: { _id: string; name: string; avatar?: string | null }[];
  }>(
    gql`
      query IntervieweeOptions {
        interviewees {
          _id
          name
          avatar
        }
      }
    `,
    undefined,
    "cache-first"
  );
  return data.interviewees;
}

export interface UserAvailabilityRecord {
  userId: string;
  days: Record<string, { startMin: number; endMin: number }[]>;
  updatedAt?: string | null;
}

export async function loadUserAvailabilities(userIds: string[]): Promise<UserAvailabilityRecord[]> {
  if (!userIds.length) return [];
  const data = await runQuery<{ userAvailabilities: UserAvailabilityRecord[] }>(
    gql`
      query UserAvailabilities($userIds: [ID!]) {
        userAvailabilities(userIds: $userIds) {
          userId
          days
          updatedAt
        }
      }
    `,
    { userIds }
  );
  return data.userAvailabilities ?? [];
}

export async function updateUserAvailability(
  userId: string,
  days: Record<string, { startMin: number; endMin: number }[]>
): Promise<UserAvailabilityRecord> {
  const data = await runMutation<{ updateUserAvailability: UserAvailabilityRecord }>(
    gql`
      mutation UpdateUserAvailability($userId: ID!, $days: JSON!) {
        updateUserAvailability(userId: $userId, days: $days) {
          userId
          days
          updatedAt
        }
      }
    `,
    { userId, days }
  );
  return data.updateUserAvailability;
}

export async function loadInterviewees(): Promise<IntervieweeFull[]> {
  const data = await runQuery<{ interviewees: IntervieweeFull[] }>(
    gql`
      query Interviewees {
        interviewees {
          _id
          name
          email
          location
          linkedin
          phone
          createdAt
          updatedAt
        }
      }
    `
  );
  return data.interviewees;
}

export async function loadInterviewee(id: string) {
  const data = await runQuery<{ interviewee: IntervieweeFull | null }>(
    gql`
      query Interviewee($id: ID!) {
        interviewee(id: $id) {
          _id
          name
          email
          location
          linkedin
          phone
          createdAt
          updatedAt
        }
      }
    `,
    { id }
  );
  return data.interviewee;
}

export async function createInterviewee(input: {
  name?: string;
  email?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
}): Promise<IntervieweeFull> {
  const data = await runMutation<{ createInterviewee: IntervieweeFull }>(
    gql`
      mutation CreateInterviewee(
        $name: String
        $email: String
        $location: String
        $linkedin: String
        $phone: String
      ) {
        createInterviewee(
          name: $name
          email: $email
          location: $location
          linkedin: $linkedin
          phone: $phone
        ) {
          _id
          name
          email
          location
          linkedin
          phone
          createdAt
          updatedAt
        }
      }
    `,
    input
  );
  return data.createInterviewee;
}

export async function updateInterviewee(input: {
  id: string;
  name?: string;
  email?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
}): Promise<IntervieweeFull> {
  const data = await runMutation<{ updateInterviewee: IntervieweeFull }>(
    gql`
      mutation UpdateInterviewee(
        $id: ID!
        $name: String
        $email: String
        $location: String
        $linkedin: String
        $phone: String
      ) {
        updateInterviewee(
          id: $id
          name: $name
          email: $email
          location: $location
          linkedin: $linkedin
          phone: $phone
        ) {
          _id
          name
          email
          location
          linkedin
          phone
          createdAt
          updatedAt
        }
      }
    `,
    input
  );
  return data.updateInterviewee;
}

export async function deleteInterviewee(id: string) {
  await runMutation(
    gql`
      mutation DeleteInterviewee($id: ID!) {
        deleteInterviewee(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

// ----- Users -----

export async function loadUsers() {
  const data = await runQuery<{ users: Record<string, unknown>[] }>(
    gql`
      query Users {
        users {
          _id
          email
          name
          location
          linkedin
          phone
          avatar
          banned
          role
          accessibleProfiles
          accessibleInterviewees
          createdAt
          updatedAt
        }
      }
    `
  );
  return data.users;
}

export async function createUser(input: {
  email: string;
  password: string;
  banned?: boolean;
  role?: string;
  name?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
}) {
  const data = await runMutation<{ createUser: Record<string, unknown> }>(
    gql`
      mutation CreateUser(
        $email: String!
        $password: String!
        $banned: Boolean
        $role: UserRole
        $name: String
        $location: String
        $linkedin: String
        $phone: String
      ) {
        createUser(
          email: $email
          password: $password
          banned: $banned
          role: $role
          name: $name
          location: $location
          linkedin: $linkedin
          phone: $phone
        ) {
          _id
          email
          name
          location
          linkedin
          phone
          avatar
          banned
          role
          accessibleProfiles
          accessibleInterviewees
          createdAt
          updatedAt
        }
      }
    `,
    input
  );
  return data.createUser;
}

export async function updateUser(input: {
  id: string;
  banned?: boolean;
  role?: string;
  name?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
  accessibleProfiles?: string[];
  accessibleInterviewees?: string[];
}) {
  await runMutation(
    gql`
      mutation UpdateUser(
        $id: ID!
        $banned: Boolean
        $role: UserRole
        $name: String
        $location: String
        $linkedin: String
        $phone: String
        $accessibleProfiles: [ID!]
        $accessibleInterviewees: [ID!]
      ) {
        updateUser(
          id: $id
          banned: $banned
          role: $role
          name: $name
          location: $location
          linkedin: $linkedin
          phone: $phone
          accessibleProfiles: $accessibleProfiles
          accessibleInterviewees: $accessibleInterviewees
        ) {
          ok
        }
      }
    `,
    input
  );
}

export async function resetUserPassword(id: string, password: string) {
  await runMutation(
    gql`
      mutation ResetUserPassword($id: ID!, $password: String!) {
        resetUserPassword(id: $id, password: $password) {
          ok
        }
      }
    `,
    { id, password }
  );
}

export async function deleteUser(id: string) {
  await runMutation(
    gql`
      mutation DeleteUser($id: ID!) {
        deleteUser(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

export async function updatePassword(currentPassword: string, newPassword: string) {
  await runMutation(
    gql`
      mutation UpdatePassword($currentPassword: String!, $newPassword: String!) {
        updatePassword(currentPassword: $currentPassword, newPassword: $newPassword) {
          ok
        }
      }
    `,
    { currentPassword, newPassword }
  );
}

export type MeProfile = {
  _id: string | null;
  email: string | null;
  name: string;
  location: string;
  linkedin: string;
  phone: string;
  avatar: string | null;
  role: string | null;
};

export async function loadMe(): Promise<MeProfile> {
  const data = await runQuery<{ me: MeProfile | null }>(
    gql`
      query Me {
        me {
          _id
          email
          name
          location
          linkedin
          phone
          avatar
          role
        }
      }
    `
  );
  const me = data.me;
  return {
    _id: me?._id ?? null,
    email: me?.email ?? null,
    name: me?.name ?? "",
    location: me?.location ?? "",
    linkedin: me?.linkedin ?? "",
    phone: me?.phone ?? "",
    avatar: typeof me?.avatar === "string" ? me.avatar : null,
    role: me?.role ?? null,
  };
}

export async function updateMyProfile(input: {
  name?: string;
  location?: string;
  linkedin?: string;
  phone?: string;
}) {
  await runMutation(
    gql`
      mutation UpdateMyProfile(
        $name: String
        $location: String
        $linkedin: String
        $phone: String
      ) {
        updateMyProfile(
          name: $name
          location: $location
          linkedin: $linkedin
          phone: $phone
        ) {
          ok
        }
      }
    `,
    input
  );
}

// ----- Applications -----

export async function loadApplications(vars: {
  page?: number;
  pageSize?: number;
  search?: string;
  profileIds?: string[];
  statuses?: string[];
  bot?: boolean;
  createdFrom?: string;
  createdTo?: string;
  sortBy?: string;
  sortOrder?: string;
}) {
  const data = await runQuery<{
    applications: { applications: Record<string, unknown>[]; total: number };
  }>(
    gql`
      query Applications(
        $page: Int
        $pageSize: Int
        $search: String
        $profileIds: [ID!]
        $statuses: [ApplicationStatus!]
        $bot: Boolean
        $createdFrom: String
        $createdTo: String
        $sortBy: String
        $sortOrder: String
      ) {
        applications(
          page: $page
          pageSize: $pageSize
          search: $search
          profileIds: $profileIds
          statuses: $statuses
          bot: $bot
          createdFrom: $createdFrom
          createdTo: $createdTo
          sortBy: $sortBy
          sortOrder: $sortOrder
        ) {
          applications {
            ${APPLICATION_LIST_FIELDS}
          }
          total
        }
      }
    `,
    vars
  );
  return data.applications;
}

export async function loadApplication(id: string) {
  const data = await runQuery<{ application: Record<string, unknown> | null }>(
    gql`
      query Application($id: ID!) {
        application(id: $id) {
          ${APPLICATION_FIELDS}
        }
      }
    `,
    { id }
  );
  return data.application;
}

export interface ApplicationQuestionInput {
  question: string;
  answer?: string | string[] | null;
  type: string;
  required: boolean;
}

export interface ApplicationInput {
  company?: string;
  title?: string;
  description?: string;
  link?: string;
  originalLink?: string;
  aboutCompany?: string;
  profileId?: string;
  resume?: unknown;
  status?: string;
  questions?: ApplicationQuestionInput[];
  coverLetter?: string;
}

export async function createApplication(input: ApplicationInput) {
  const data = await runMutation<{ createApplication: { id: string } }>(
    gql`
      mutation CreateApplication($input: ApplicationInput!) {
        createApplication(input: $input) {
          id
        }
      }
    `,
    { input }
  );
  return data.createApplication;
}

export async function updateApplication(id: string, input: ApplicationInput) {
  await runMutation(
    gql`
      mutation UpdateApplication($id: ID!, $input: ApplicationInput!) {
        updateApplication(id: $id, input: $input) {
          ok
        }
      }
    `,
    { id, input }
  );
}

export async function updateApplicationsStatus(
  ids: string[],
  vars: { status?: string; bot?: boolean }
) {
  await runMutation(
    gql`
      mutation UpdateApplicationsStatus(
        $ids: [ID!]!
        $status: ApplicationStatus
        $bot: Boolean
      ) {
        updateApplicationsStatus(ids: $ids, status: $status, bot: $bot) {
          ok
        }
      }
    `,
    { ids, ...vars }
  );
}

export async function deleteApplications(ids: string[]) {
  await runMutation(
    gql`
      mutation DeleteApplications($ids: [ID!]!) {
        deleteApplications(ids: $ids) {
          ok
        }
      }
    `,
    { ids }
  );
}

export async function generateResume(input: {
  company: string;
  title: string;
  aboutCompany?: string;
  description: string;
  link?: string;
  profileId: string;
}) {
  const data = await runMutation<{ generateResume: { id: string } }>(
    gql`
      mutation GenerateResume(
        $company: String
        $title: String
        $aboutCompany: String
        $description: String
        $link: String
        $profileId: ID
      ) {
        generateResume(
          company: $company
          title: $title
          aboutCompany: $aboutCompany
          description: $description
          link: $link
          profileId: $profileId
        ) {
          id
        }
      }
    `,
    input
  );
  return data.generateResume;
}

// ----- Interviews -----

export async function loadInterviews(vars: {
  page?: number;
  pageSize?: number;
  applicationIds?: string[];
  scheduleOnly?: boolean;
  interviewsTab?: boolean;
  dateFrom?: string;
  dateTo?: string;
  id?: string;
}) {
  const data = await runQuery<{
    interviews: { interviews: Record<string, unknown>[]; total: number };
  }>(
    gql`
      query Interviews(
        $page: Int
        $pageSize: Int
        $applicationIds: [ID!]
        $scheduleOnly: Boolean
        $interviewsTab: Boolean
        $dateFrom: String
        $dateTo: String
        $id: ID
      ) {
        interviews(
          page: $page
          pageSize: $pageSize
          applicationIds: $applicationIds
          scheduleOnly: $scheduleOnly
          interviewsTab: $interviewsTab
          dateFrom: $dateFrom
          dateTo: $dateTo
          id: $id
        ) {
          interviews
          total
        }
      }
    `,
    vars
  );
  return data.interviews;
}

/** Fire-and-forget safe: promotes past scheduled interviews to waiting_feedback. */
export async function promotePastScheduledToWaitingFeedback(): Promise<number> {
  const data = await runQuery<{ promotePastScheduledToWaitingFeedback: number }>(
    gql`
      query PromotePastScheduledToWaitingFeedback {
        promotePastScheduledToWaitingFeedback
      }
    `
  );
  return data.promotePastScheduledToWaitingFeedback;
}

export async function loadInterview(slug: string) {
  const data = await runQuery<{ interview: Record<string, unknown> | null }>(
    gql`
      query Interview($slug: String!) {
        interview(slug: $slug)
      }
    `,
    { slug }
  );
  return data.interview;
}

export async function loadInterviewsTodayCount() {
  const data = await runQuery<{ interviewsTodayCount: { count: number; dayKey: string } }>(
    gql`
      query InterviewsTodayCount {
        interviewsTodayCount {
          count
          dayKey
        }
      }
    `
  );
  return data.interviewsTodayCount;
}

export async function createInterview(applicationId: string) {
  const data = await runMutation<{ createInterview: { slug: string; id: string } }>(
    gql`
      mutation CreateInterview($applicationId: ID!) {
        createInterview(applicationId: $applicationId)
      }
    `,
    { applicationId }
  );
  return data.createInterview;
}

export async function updateInterview(vars: {
  slug: string;
  status?: string;
  scheduleQueueMode?: string | null;
  interview?: Record<string, unknown> | null;
  reschedule?: boolean;
}) {
  const data = await runMutation<{ updateInterview: Record<string, unknown> }>(
    gql`
      mutation UpdateInterview(
        $slug: String!
        $status: String
        $scheduleQueueMode: String
        $interview: JSON
        $reschedule: Boolean
      ) {
        updateInterview(
          slug: $slug
          status: $status
          scheduleQueueMode: $scheduleQueueMode
          interview: $interview
          reschedule: $reschedule
        )
      }
    `,
    vars
  );
  return data.updateInterview;
}

// ----- Tasks -----

export interface TaskRecord {
  _id: string;
  applicationId?: string | null;
  profileId?: string | null;
  company: string;
  jobTitle: string;
  jobLink?: string | null;
  profileName: string;
  profileDetailLink?: string | null;
  profileColor?: string | null;
  applicationStatus?: string | null;
  deadline?: string | null;
  type: string;
  assigneeId?: string | null;
  assigneeName?: string | null;
  assigneeAvatar?: string | null;
  createdById?: string | null;
  createdByName?: string | null;
  createdByAvatar?: string | null;
  status: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string | null;
  passedAt?: string | null;
}

export interface TaskInput {
  applicationId?: string | null;
  deadline: string;
  type: string;
  assigneeId: string;
  status?: string | null;
  description: string;
}

const TASK_FIELDS = `
  _id
  applicationId
  profileId
  company
  jobTitle
  jobLink
  profileName
  profileDetailLink
  profileColor
  applicationStatus
  deadline
  type
  assigneeId
  assigneeName
  assigneeAvatar
  createdById
  createdByName
  createdByAvatar
  status
  description
  createdAt
  updatedAt
  submittedAt
  passedAt
`;

export async function loadTasks(vars: {
  page?: number;
  pageSize?: number;
  search?: string;
  applicationId?: string;
  statuses?: string[];
  types?: string[];
  profileIds?: string[];
  assigneeIds?: string[];
}) {
  const data = await runQuery<{ tasks: { tasks: TaskRecord[]; total: number } }>(
    gql`
      query Tasks(
        $page: Int
        $pageSize: Int
        $search: String
        $applicationId: ID
        $statuses: [TaskStatus!]
        $types: [TaskType!]
        $profileIds: [ID!]
        $assigneeIds: [ID!]
      ) {
        tasks(
          page: $page
          pageSize: $pageSize
          search: $search
          applicationId: $applicationId
          statuses: $statuses
          types: $types
          profileIds: $profileIds
          assigneeIds: $assigneeIds
        ) {
          tasks {
            ${TASK_FIELDS}
          }
          total
        }
      }
    `,
    vars
  );
  return data.tasks;
}

export async function loadTask(id: string) {
  const data = await runQuery<{ task: TaskRecord | null }>(
    gql`
      query Task($id: ID!) {
        task(id: $id) {
          ${TASK_FIELDS}
        }
      }
    `,
    { id }
  );
  return data.task;
}

export async function loadTasksPendingCount() {
  const data = await runQuery<{ tasksPendingCount: number }>(
    gql`
      query TasksPendingCount {
        tasksPendingCount
      }
    `
  );
  return data.tasksPendingCount;
}

export async function createTask(input: TaskInput) {
  const data = await runMutation<{ createTask: { id: string } }>(
    gql`
      mutation CreateTask($input: TaskInput!) {
        createTask(input: $input) {
          id
        }
      }
    `,
    { input }
  );
  return data.createTask;
}

export async function updateTask(id: string, input: TaskInput) {
  await runMutation(
    gql`
      mutation UpdateTask($id: ID!, $input: TaskInput!) {
        updateTask(id: $id, input: $input) {
          ok
        }
      }
    `,
    { id, input }
  );
}

export async function deleteTask(id: string) {
  await runMutation(
    gql`
      mutation DeleteTask($id: ID!) {
        deleteTask(id: $id) {
          ok
        }
      }
    `,
    { id }
  );
}

export async function deleteInterview(slug: string) {
  await runMutation(
    gql`
      mutation DeleteInterview($slug: String!) {
        deleteInterview(slug: $slug) {
          ok
        }
      }
    `,
    { slug }
  );
}

// ----- Dashboard -----

export async function loadDashboardStats(vars: {
  from?: string;
  to?: string;
  period?: string;
  profile?: string;
  bidder?: string;
}) {
  const data = await runQuery<{ dashboardStats: Record<string, unknown> }>(
    gql`
      query DashboardStats(
        $from: String
        $to: String
        $period: String
        $profile: ID
        $bidder: String
      ) {
        dashboardStats(
          from: $from
          to: $to
          period: $period
          profile: $profile
          bidder: $bidder
        )
      }
    `,
    vars
  );
  return data.dashboardStats;
}

export type BidderStatsProfile = {
  profileId: string;
  name: string;
  color: string | null;
};

export type BidderStatsPoint = {
  date: string;
  total: number;
  profiles: { profileId: string; count: number }[];
};

export type BidderStats = {
  total: number;
  profiles: BidderStatsProfile[];
  points: BidderStatsPoint[];
};

export type BidderOption = {
  _id: string;
  name: string;
};

export async function loadBidderStats(vars?: { from?: string; to?: string }): Promise<BidderStats> {
  const data = await runQuery<{ bidderStats: BidderStats }>(
    gql`
      query BidderStats($from: String, $to: String) {
        bidderStats(from: $from, to: $to) {
          total
          profiles {
            profileId
            name
            color
          }
          points {
            date
            total
            profiles {
              profileId
              count
            }
          }
        }
      }
    `,
    vars ?? {}
  );
  return data.bidderStats;
}

export async function loadBidderOptions(): Promise<BidderOption[]> {
  const data = await runQuery<{ bidderOptions: BidderOption[] }>(
    gql`
      query BidderOptions {
        bidderOptions {
          _id
          name
        }
      }
    `,
    undefined,
    "cache-first"
  );
  return data.bidderOptions;
}

// ----- Banned companies -----

export async function loadBannedCompanies(): Promise<string[]> {
  const data = await runQuery<{ bannedCompanies: string[] }>(
    gql`
      query BannedCompanies {
        bannedCompanies
      }
    `
  );
  return data.bannedCompanies;
}

export async function setBannedCompanies(companies: string[]): Promise<string[]> {
  const data = await runMutation<{ setBannedCompanies: string[] }>(
    gql`
      mutation SetBannedCompanies($companies: [String!]!) {
        setBannedCompanies(companies: $companies)
      }
    `,
    { companies }
  );
  return data.setBannedCompanies;
}

export async function addBannedCompanies(companies: string[]): Promise<string[]> {
  const data = await runMutation<{ addBannedCompanies: string[] }>(
    gql`
      mutation AddBannedCompanies($companies: [String!]!) {
        addBannedCompanies(companies: $companies)
      }
    `,
    { companies }
  );
  return data.addBannedCompanies;
}

const ZADARMA_SETTINGS_FIELDS = `
  apiKey
  apiSecret
  apiSecretSet
  channels {
    id
    name
    slackTeamId
    slackTeamName
    slackChannelId
    slackChannelName
    calledDids
    events
    enabled
  }
`;

export interface ZadarmaChannelRecord {
  id: string;
  name: string;
  slackTeamId: string;
  slackTeamName: string;
  slackChannelId: string;
  slackChannelName: string;
  calledDids: string[];
  events: string[];
  enabled: boolean;
}

export interface ZadarmaSettingsRecord {
  apiKey: string;
  apiSecret: string;
  apiSecretSet: boolean;
  channels: ZadarmaChannelRecord[];
}

export interface ZadarmaDirectNumberRecord {
  number: string;
  label: string;
  status: string;
  pbxNumber: string;
  displayName: string;
}

function zadarmaChannelInput(channel: ZadarmaChannelRecord) {
  return {
    id: channel.id,
    name: channel.name,
    slackTeamId: channel.slackTeamId,
    slackTeamName: channel.slackTeamName,
    slackChannelId: channel.slackChannelId,
    slackChannelName: channel.slackChannelName,
    calledDids: channel.calledDids,
    events: channel.events,
    enabled: channel.enabled,
  };
}

export interface SlackWorkspaceRecord {
  teamId: string;
  teamName: string;
}

export interface SlackIntegrationRecord {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  workspaces: SlackWorkspaceRecord[];
}

export interface SlackChannelOptionRecord {
  id: string;
  name: string;
  isPrivate: boolean;
}

const SLACK_INTEGRATION_FIELDS = `
  configured
  clientId
  clientSecret
  redirectUri
  workspaces {
    teamId
    teamName
  }
`;

export async function updateSlackAppCredentials(
  clientId: string,
  clientSecret?: string
): Promise<SlackIntegrationRecord> {
  const data = await runMutation<{ updateSlackAppCredentials: SlackIntegrationRecord }>(
    gql`
      mutation UpdateSlackAppCredentials($clientId: String!, $clientSecret: String) {
        updateSlackAppCredentials(clientId: $clientId, clientSecret: $clientSecret) {
          ${SLACK_INTEGRATION_FIELDS}
        }
      }
    `,
    { clientId, clientSecret: clientSecret || null }
  );
  return data.updateSlackAppCredentials;
}

export async function loadSlackIntegration(): Promise<SlackIntegrationRecord> {
  const data = await runQuery<{ slackIntegration: SlackIntegrationRecord }>(
    gql`
      query SlackIntegration {
        slackIntegration {
          ${SLACK_INTEGRATION_FIELDS}
        }
      }
    `
  );
  return data.slackIntegration;
}

export async function loadSlackChannels(teamId: string): Promise<SlackChannelOptionRecord[]> {
  const data = await runQuery<{ slackChannels: SlackChannelOptionRecord[] }>(
    gql`
      query SlackChannels($teamId: ID!) {
        slackChannels(teamId: $teamId) {
          id
          name
          isPrivate
        }
      }
    `,
    { teamId }
  );
  return data.slackChannels;
}

export async function disconnectSlackWorkspace(teamId: string): Promise<SlackIntegrationRecord> {
  const data = await runMutation<{ disconnectSlackWorkspace: SlackIntegrationRecord }>(
    gql`
      mutation DisconnectSlackWorkspace($teamId: ID!) {
        disconnectSlackWorkspace(teamId: $teamId) {
          ${SLACK_INTEGRATION_FIELDS}
        }
      }
    `,
    { teamId }
  );
  return data.disconnectSlackWorkspace;
}

export async function loadZadarmaSettings(): Promise<ZadarmaSettingsRecord> {
  const data = await runQuery<{ zadarmaSettings: ZadarmaSettingsRecord }>(
    gql`
      query ZadarmaSettings {
        zadarmaSettings {
          ${ZADARMA_SETTINGS_FIELDS}
        }
      }
    `
  );
  return data.zadarmaSettings;
}

export async function updateZadarmaCredentials(
  apiKey: string,
  apiSecret?: string
): Promise<ZadarmaSettingsRecord> {
  const data = await runMutation<{ updateZadarmaCredentials: ZadarmaSettingsRecord }>(
    gql`
      mutation UpdateZadarmaCredentials($apiKey: String!, $apiSecret: String) {
        updateZadarmaCredentials(apiKey: $apiKey, apiSecret: $apiSecret) {
          ${ZADARMA_SETTINGS_FIELDS}
        }
      }
    `,
    { apiKey, apiSecret: apiSecret || null }
  );
  return data.updateZadarmaCredentials;
}

export async function loadZadarmaDirectNumbers(): Promise<ZadarmaDirectNumberRecord[]> {
  const data = await runQuery<{ zadarmaDirectNumbers: ZadarmaDirectNumberRecord[] }>(
    gql`
      query ZadarmaDirectNumbers {
        zadarmaDirectNumbers {
          number
          label
          status
          pbxNumber
          displayName
        }
      }
    `
  );
  return data.zadarmaDirectNumbers;
}

export async function saveZadarmaChannels(
  channels: ZadarmaChannelRecord[]
): Promise<ZadarmaSettingsRecord> {
  const data = await runMutation<{ saveZadarmaChannels: ZadarmaSettingsRecord }>(
    gql`
      mutation SaveZadarmaChannels($channels: [ZadarmaChannelInput!]!) {
        saveZadarmaChannels(channels: $channels) {
          ${ZADARMA_SETTINGS_FIELDS}
        }
      }
    `,
    { channels: channels.map(zadarmaChannelInput) }
  );
  return data.saveZadarmaChannels;
}

export async function saveZadarmaChannel(
  channel: ZadarmaChannelRecord
): Promise<ZadarmaSettingsRecord> {
  const data = await runMutation<{ saveZadarmaChannel: ZadarmaSettingsRecord }>(
    gql`
      mutation SaveZadarmaChannel($channel: ZadarmaChannelInput!) {
        saveZadarmaChannel(channel: $channel) {
          ${ZADARMA_SETTINGS_FIELDS}
        }
      }
    `,
    { channel: zadarmaChannelInput(channel) }
  );
  return data.saveZadarmaChannel;
}

export async function deleteZadarmaChannel(id: string): Promise<ZadarmaSettingsRecord> {
  const data = await runMutation<{ deleteZadarmaChannel: ZadarmaSettingsRecord }>(
    gql`
      mutation DeleteZadarmaChannel($id: ID!) {
        deleteZadarmaChannel(id: $id) {
          ${ZADARMA_SETTINGS_FIELDS}
        }
      }
    `,
    { id }
  );
  return data.deleteZadarmaChannel;
}
