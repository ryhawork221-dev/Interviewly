/** 24-char hex (Mongo ObjectId string), case-insensitive */
function isObjectIdString(s: string): boolean {
  return /^[a-f0-9]{24}$/i.test(s);
}

/** URL-safe id: `{applicationObjectId}--{interviewObjectId}` */
export function interviewDetailSlug(applicationId: string, interviewId: string): string {
  return `${applicationId}--${interviewId}`;
}

export function parseInterviewDetailSlug(slug: string): { applicationId: string; interviewId: string } | null {
  const idx = slug.indexOf("--");
  if (idx <= 0 || idx === slug.length - 2) return null;
  const applicationId = slug.slice(0, idx);
  const interviewId = slug.slice(idx + 2);
  if (!isObjectIdString(applicationId) || !isObjectIdString(interviewId)) return null;
  return { applicationId, interviewId };
}
