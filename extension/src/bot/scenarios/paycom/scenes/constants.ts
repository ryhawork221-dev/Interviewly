/** Paycom-specific scene ids (in addition to DEFAULT_SCENES). */
export const PAYCOM_SCENES = {
  description: "description",
  quickApply: "quickApply",
  signup: "signup",
  signIn: "signIn",
  forgotPassword: "forgotPassword",
  emailSent: "emailSent",
  resetPassword: "resetPassword",
  candidateHome: "candidateHome",
  prerequisite: "prerequisite",
  application: "application",
} as const;

/** Static password for Paycom account sign-in. */
export const PAYCOM_PASSWORD = "W:Xy7B7-DaYw5xZa";
