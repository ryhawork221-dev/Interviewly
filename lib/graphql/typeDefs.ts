export const typeDefs = /* GraphQL */ `
  scalar JSON
  scalar DateTime

  enum ApplicationStatus {
    applying
    processing
    applied
    withheld
    accepted
    declined
    cancelled
  }

  enum UserRole {
    admin
    bidder
    interviewee
  }

  type PersonalInfo {
    name: String!
    title: String!
    location: String!
    email: String!
    phone: String!
    linkedin: String
  }

  type SkillCategory {
    category: String!
    skills: [String!]!
  }

  type Education {
    degree: String!
    major: String!
    school: String!
    startDate: String!
    endDate: String!
  }

  type Experience {
    title: String!
    company: String!
    startDate: String!
    endDate: String!
    location: String!
    descriptionLines: [String!]!
  }

  type Certification {
    name: String!
    issuer: String!
    date: String!
  }

  type Resume {
    info: PersonalInfo!
    summary: String!
    skills: [SkillCategory!]!
    education: [Education!]!
    experience: [Experience!]!
    certifications: [Certification!]!
  }

  type ProfileReference {
    name: String!
    title: String
    company: String
    email: String
    phone: String
    type: String
    relationship: String
    linkedin: String
  }

  type ProfileDetail {
    firstName: String!
    middleName: String
    lastName: String!
    addressLine1: String!
    city: String!
    state: String!
    zipCode: String!
    county: String!
    phone: String!
    email: String!
    linkedin: String
    linkedinT: String
    github: String
    website: String
    references: [ProfileReference!]
    color: String
  }

  type Job {
    company: String!
    aboutCompany: String
    title: String!
    description: String!
    link: String
    originalLink: String
  }

  type ApplicationQuestion {
    question: String!
    answer: JSON
    type: String!
    required: Boolean!
  }

  type Application {
    _id: ID!
    associatedProfile: ID!
    associatedJob: Job!
    resume: Resume!
    createdAt: DateTime!
    updatedAt: DateTime!
    appliedAt: DateTime
    acceptedAt: DateTime
    status: ApplicationStatus!
    bot: Boolean!
    bidder: ID
    templateId: ID
    schedulingInterviewId: ID
    questions: [ApplicationQuestion!]
    coverLetter: String
  }

  type Profile {
    _id: ID!
    profile: Resume!
    detail: ProfileDetail
    detailLink: String
    templateId: ID
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Template {
    _id: ID!
    name: String!
    template: String
    default: Boolean
    createdAt: String
    updatedAt: String
  }

  type Prompt {
    _id: ID!
    name: String!
    prompt: String
    createdAt: String
    updatedAt: String
  }

  type RelayPromptOption {
    id: ID!
    name: String!
  }

  type Interviewee {
    _id: ID!
    name: String!
    email: String
    location: String
    linkedin: String
    phone: String
    avatar: String
    createdAt: String
    updatedAt: String
  }

  type User {
    _id: ID!
    email: String!
    name: String
    location: String
    linkedin: String
    phone: String
    avatar: String
    banned: Boolean
    role: UserRole!
    accessibleProfiles: [ID!]
    accessibleInterviewees: [ID!]
    createdAt: String
    updatedAt: String
  }

  type UserAvailability {
    userId: ID!
    days: JSON!
    updatedAt: String
  }

  type Me {
    _id: ID
    email: String
    name: String
    location: String
    linkedin: String
    phone: String
    avatar: String
    role: UserRole
  }

  type ApplicationsPage {
    applications: [Application!]!
    total: Int!
  }

  type InterviewsPage {
    interviews: [JSON!]!
    total: Int!
  }

  type TodayCount {
    count: Int!
    dayKey: String!
  }

  type SlackWorkspace {
    teamId: ID!
    teamName: String!
  }

  type SlackIntegration {
    configured: Boolean!
    clientId: String!
    clientSecret: String!
    redirectUri: String!
    workspaces: [SlackWorkspace!]!
  }

  type SlackChannelOption {
    id: ID!
    name: String!
    isPrivate: Boolean!
  }

  type ZadarmaChannel {
    id: ID!
    name: String!
    slackTeamId: String!
    slackTeamName: String!
    slackChannelId: String!
    slackChannelName: String!
    calledDids: [String!]!
    events: [String!]!
    enabled: Boolean!
  }

  input ZadarmaChannelInput {
    id: ID
    name: String
    slackTeamId: String!
    slackTeamName: String
    slackChannelId: String!
    slackChannelName: String
    calledDids: [String!]
    events: [String!]
    enabled: Boolean
  }

  type ZadarmaSettings {
    apiKey: String!
    apiSecret: String!
    apiSecretSet: Boolean!
    channels: [ZadarmaChannel!]!
  }

  type ZadarmaDirectNumber {
    number: String!
    label: String!
    status: String!
    pbxNumber: String!
    displayName: String!
  }

  enum TaskType {
    assessment
    async_interview
    other
  }

  enum TaskStatus {
    pending
    submitted
    passed
    failed
    overdue
  }

  type Task {
    _id: ID!
    applicationId: ID
    profileId: ID
    company: String!
    jobTitle: String!
    jobLink: String
    profileName: String!
    profileDetailLink: String
    profileColor: String
    applicationStatus: String
    deadline: String
    type: TaskType!
    assigneeId: ID
    assigneeName: String
    assigneeAvatar: String
    createdById: ID
    createdByName: String
    createdByAvatar: String
    status: TaskStatus!
    description: String!
    createdAt: DateTime!
    updatedAt: DateTime!
    submittedAt: DateTime
    passedAt: DateTime
  }

  type TasksPage {
    tasks: [Task!]!
    total: Int!
  }

  input TaskInput {
    applicationId: ID
    deadline: String!
    type: TaskType!
    assigneeId: ID!
    status: TaskStatus
    description: String!
  }

  type BidderStatsProfile {
    profileId: ID!
    name: String!
    color: String
  }

  type BidderStatsProfileCount {
    profileId: ID!
    count: Int!
  }

  type BidderStatsPoint {
    date: String!
    total: Int!
    profiles: [BidderStatsProfileCount!]!
  }

  type BidderStats {
    total: Int!
    profiles: [BidderStatsProfile!]!
    points: [BidderStatsPoint!]!
  }

  type BidderOption {
    _id: ID!
    name: String!
  }

  type MutationResult {
    ok: Boolean!
  }

  type CreateResult {
    id: ID!
  }

  input ApplicationQuestionInput {
    question: String!
    answer: JSON
    type: String!
    required: Boolean!
  }

  input ApplicationInput {
    company: String
    title: String
    description: String
    link: String
    originalLink: String
    aboutCompany: String
    profileId: ID
    resume: JSON
    status: ApplicationStatus
    bot: Boolean
    questions: [ApplicationQuestionInput!]
    coverLetter: String
  }

  type ExtensionPendingJobJson {
    remaining: Int!
    data: JSON
    filename: String
  }

  type ExtensionCheckApplication {
    profileUsedForCompany: Boolean!
    profileUsedForCompanyInStore: Boolean!
    companyBanned: Boolean!
  }

  enum ApplicationCountBotFilter {
    all
    bot
    human
  }

  type ProfileApplicationCounts {
    profileId: ID!
    bot: JSON
    human: JSON
  }

  type ExtensionStoreJobResult {
    id: ID!
    duplicateCompany: Boolean!
  }

  input ExtensionStoreJobInput {
    company: String!
    title: String!
    jd: String!
    link: String!
    originalLink: String
    about: String
    profileId: ID
  }

  input ExtensionImportJobJsonInput {
    data: JSON!
    resume: JSON!
  }

  type JobPrompt {
    trackId: ID!
    applicationId: ID!
    path: String!
    company: String!
    title: String!
    prompt: String!
    createdAt: DateTime!
  }

  type AnswerResult {
    trackId: ID!
    answer: String!
  }

  type SendQuestionsResult {
    trackId: ID!
  }

  type Query {
    me: Me

    profiles(ids: [ID!]): [Profile!]!
    profile(id: ID!): Profile

    templates(ids: [ID!]): [Template!]!
    template(id: ID!): Template

    prompts(ids: [ID!]): [Prompt!]!
    prompt(id: ID!): Prompt

    interviewees(ids: [ID!]): [Interviewee!]!
    interviewee(id: ID!): Interviewee

    users(ids: [ID!]): [User!]!
    user(id: ID!): User

    applications(
      page: Int
      pageSize: Int
      search: String
      profileId: ID
      profileIds: [ID!]
      status: ApplicationStatus
      statuses: [ApplicationStatus!]
      bot: Boolean
      createdFrom: String
      createdTo: String
      sortBy: String
      sortOrder: String
    ): ApplicationsPage!
    application(id: ID!): Application

    interviews(
      page: Int
      pageSize: Int
      applicationIds: [ID!]
      scheduleOnly: Boolean
      interviewsTab: Boolean
      dateFrom: String
      dateTo: String
      id: ID
    ): InterviewsPage!
    interview(slug: String!): JSON
    interviewsTodayCount: TodayCount!
    promotePastScheduledToWaitingFeedback: Int!

    tasks(
      page: Int
      pageSize: Int
      search: String
      applicationId: ID
      statuses: [TaskStatus!]
      types: [TaskType!]
      profileIds: [ID!]
      assigneeIds: [ID!]
    ): TasksPage!
    task(id: ID!): Task
    tasksPendingCount: Int!

    dashboardStats(
      from: String
      to: String
      period: String
      profile: ID
      bidder: String
    ): JSON!

    bidderStats(from: String, to: String): BidderStats!
    bidderOptions: [BidderOption!]!

    bannedCompanies: [String!]!
    zadarmaSettings: ZadarmaSettings!
    zadarmaDirectNumbers: [ZadarmaDirectNumber!]!
    slackIntegration: SlackIntegration!
    slackChannels(teamId: ID!): [SlackChannelOption!]!

    extensionCheckApplication(company: String, profileId: ID): ExtensionCheckApplication!
    profileApplicationCounts(
      profileIds: [ID!]!
      bot: ApplicationCountBotFilter
      statuses: [ApplicationStatus!]
    ): [ProfileApplicationCounts!]!

    listeningPaths: [String!]!
    relayPrompts: [RelayPromptOption!]!
    relayPromptContent(id: ID!): String!

    userAvailabilities(userIds: [ID!]): [UserAvailability!]!
  }

  type Mutation {
    createProfile(profile: JSON, detail: JSON, detailLink: String, templateId: ID): CreateResult!
    updateProfile(id: ID!, profile: JSON, detail: JSON, detailLink: String, templateId: ID): MutationResult!
    deleteProfile(id: ID!): MutationResult!

    createTemplate(name: String, template: String, default: Boolean): CreateResult!
    updateTemplate(id: ID!, name: String, template: String, default: Boolean): MutationResult!
    deleteTemplate(id: ID!): MutationResult!

    createPrompt(name: String, prompt: String): CreateResult!
    updatePrompt(id: ID!, name: String, prompt: String): MutationResult!
    deletePrompt(id: ID!): MutationResult!

    createInterviewee(
      name: String
      email: String
      location: String
      linkedin: String
      phone: String
    ): Interviewee!
    updateInterviewee(
      id: ID!
      name: String
      email: String
      location: String
      linkedin: String
      phone: String
    ): Interviewee!
    deleteInterviewee(id: ID!): MutationResult!

    createUser(
      email: String!
      password: String!
      banned: Boolean
      role: UserRole
      name: String
      location: String
      linkedin: String
      phone: String
    ): User!
    updateUser(
      id: ID!
      banned: Boolean
      role: UserRole
      name: String
      location: String
      linkedin: String
      phone: String
      accessibleProfiles: [ID!]
      accessibleInterviewees: [ID!]
    ): MutationResult!
    deleteUser(id: ID!): MutationResult!
    resetUserPassword(id: ID!, password: String!): MutationResult!
    updatePassword(currentPassword: String!, newPassword: String!): MutationResult!
    updateMyProfile(
      name: String
      location: String
      linkedin: String
      phone: String
    ): MutationResult!

    createApplication(input: ApplicationInput!): CreateResult!
    claimNextBotApplication(profileId: ID): Application
    releaseBotApplication(id: ID!): MutationResult!
    updateApplication(id: ID!, input: ApplicationInput!): MutationResult!
    updateApplicationsStatus(ids: [ID!]!, status: ApplicationStatus, bot: Boolean): MutationResult!
    deleteApplications(ids: [ID!]!): MutationResult!
    generateResume(
      company: String
      title: String
      aboutCompany: String
      description: String
      link: String
      profileId: ID
    ): CreateResult!

    createInterview(applicationId: ID!): JSON!
    updateInterview(
      slug: String!
      status: String
      scheduleQueueMode: String
      interview: JSON
      reschedule: Boolean
    ): JSON!
    deleteInterview(slug: String!): MutationResult!

    createTask(input: TaskInput!): CreateResult!
    updateTask(id: ID!, input: TaskInput!): MutationResult!
    deleteTask(id: ID!): MutationResult!

    setBannedCompanies(companies: [String!]!): [String!]!
    addBannedCompanies(companies: [String!]!): [String!]!
    updateZadarmaCredentials(apiKey: String!, apiSecret: String): ZadarmaSettings!
    saveZadarmaChannels(channels: [ZadarmaChannelInput!]!): ZadarmaSettings!
    saveZadarmaChannel(channel: ZadarmaChannelInput!): ZadarmaSettings!
    deleteZadarmaChannel(id: ID!): ZadarmaSettings!
    updateSlackAppCredentials(clientId: String!, clientSecret: String): SlackIntegration!
    disconnectSlackWorkspace(teamId: ID!): SlackIntegration!

    claimNextPendingJobJson: ExtensionPendingJobJson!
    releasePendingJobJson(id: ID!): MutationResult!
    extensionImportJobJson(input: ExtensionImportJobJsonInput!): CreateResult!
    extensionStoreJob(input: ExtensionStoreJobInput!): ExtensionStoreJobResult!

    sendApplicationQuestions(applicationId: ID!, path: String!, questions: String!): SendQuestionsResult!
    submitApplicationAnswer(trackId: ID!, answer: String!): MutationResult!

    updateUserAvailability(userId: ID!, days: JSON!): UserAvailability!
  }

  type Subscription {
    jobPrompts(path: String!): JobPrompt!
    applicationAnswer(trackId: ID!): AnswerResult!
  }
`;
