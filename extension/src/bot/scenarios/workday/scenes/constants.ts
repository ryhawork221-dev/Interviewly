/** Workday-specific scene ids (in addition to DEFAULT_SCENES). */
export const WORKDAY_SCENES = {
  createAccount: "createAccount",
  signInSocial: "signInSocial",
  signIn: "signIn",
  forgotPassword: "forgotPassword",
  resetPassword: "resetPassword",
  uploadResume: "uploadResume",
  myInformation: "myInformation",
  myExperience: "myExperience",
  applicationQuestions: "applicationQuestions",
  voluntaryDisclosures: "voluntaryDisclosures",
  selfIdentify: "selfIdentify",
  takeAssessment: "takeAssessment",
  review: "review",
} as const;

/** Static password for Workday account creation / sign-in. */
export const WORKDAY_PASSWORD = "W:Xy7B7-DaYw5xZa";  // sometimes Workday requires minimum 16 characters
