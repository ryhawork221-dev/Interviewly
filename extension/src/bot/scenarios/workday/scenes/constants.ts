/** Workday-specific scene ids (in addition to DEFAULT_SCENES). */
export const WORKDAY_SCENES = {
  createAccount: "createAccount",
  signInSocial: "signInSocial",
  signIn: "signIn",
  uploadResume: "uploadResume",
  myInformation: "myInformation",
} as const;

/** Static password for Workday account creation / sign-in. */
export const WORKDAY_PASSWORD = "W:Xy7B7-DaYw5xZ";
