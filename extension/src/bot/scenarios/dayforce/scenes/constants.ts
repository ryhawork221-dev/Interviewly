/** Dayforce-specific scene ids (in addition to DEFAULT_SCENES). */
export const DAYFORCE_SCENES = {
  description: "description",
  flowSelection: "flowSelection",
  smsConsent: "smsConsent",
  privacyPolicy: "privacyPolicy",
  candidateInfo: "candidateInfo",
  questionnaire: "questionnaire",
  submit: "submit",
  recaptcha: "recaptcha",
} as const;

/** Questionnaire sub-pages share a prefix (`questionnaire` / `questionnaire:1of4`). */
export function isQuestionnaireScene(scene: string): boolean {
  return (
    scene === DAYFORCE_SCENES.questionnaire ||
    scene.startsWith(`${DAYFORCE_SCENES.questionnaire}:`)
  );
}
