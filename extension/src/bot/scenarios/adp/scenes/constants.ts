export const ADP_SCENES = {
  privacyPolicy: "privacyPolicy",
  jobDescription: "jobDescription",
  continueApplicant: "continueApplicant",
  loginForm: "loginForm",
  choose2fa: "choose2fa",
  verifyOtp: "verifyOtp",
  applyPersonalInfo: "applyPersonalInfo",
  applyResume: "applyResume",
  applyQuestions: "applyQuestions",
  applyVsid: "applyVsid",
  applyReview: "applyReview",
  applySelfAttest: "applySelfAttest",
} as const;

export type AdpScene = (typeof ADP_SCENES)[keyof typeof ADP_SCENES];

export const ADP_WIZARD_STEPS = {
  personalInformation: "Personal Information",
  resume: "Resume",
  questions: "Questions",
  voluntarySelfId: "Voluntary Self-ID",
  review: "Review your application",
  selfAttest: "Self-Attest & Submit",
} as const;
