import type { Document, ObjectId, WithId } from "mongodb";

function toIso(d: unknown): string {
  if (d instanceof Date) return d.toISOString();
  if (typeof d === "string") return d;
  return "";
}

function oidToString(v: unknown): string {
  if (v && typeof v === "object" && "toString" in v) {
    return String((v as ObjectId).toString());
  }
  return String(v ?? "");
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v != null ? String(v) : "";
}

function optionalStr(v: unknown): string | null {
  const s = str(v).trim();
  return s ? s : null;
}

function normalizePersonalInfo(info: unknown) {
  const i = (info && typeof info === "object" ? info : {}) as Record<string, unknown>;
  return {
    name: str(i.name),
    title: str(i.title),
    location: str(i.location),
    email: str(i.email),
    phone: str(i.phone),
    linkedin: optionalStr(i.linkedin),
  };
}

function normalizeSkillCategory(item: unknown) {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    category: str(row.category),
    skills: Array.isArray(row.skills) ? row.skills.map((s) => str(s)) : [],
  };
}

function normalizeEducation(item: unknown) {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    degree: str(row.degree),
    major: str(row.major),
    school: str(row.school),
    startDate: str(row.startDate),
    endDate: str(row.endDate),
  };
}

function normalizeExperience(item: unknown) {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    title: str(row.title),
    company: str(row.company),
    startDate: str(row.startDate),
    endDate: str(row.endDate),
    location: str(row.location),
    descriptionLines: Array.isArray(row.descriptionLines)
      ? row.descriptionLines.map((line) => str(line))
      : [],
  };
}

function normalizeCertification(item: unknown) {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    name: str(row.name),
    issuer: str(row.issuer),
    date: str(row.date),
  };
}

export function normalizeResumeBody(resume: unknown) {
  const r = (resume && typeof resume === "object" ? resume : {}) as Record<string, unknown>;
  return {
    info: normalizePersonalInfo(r.info),
    summary: str(r.summary),
    skills: Array.isArray(r.skills) ? r.skills.map(normalizeSkillCategory) : [],
    education: Array.isArray(r.education) ? r.education.map(normalizeEducation) : [],
    experience: Array.isArray(r.experience) ? r.experience.map(normalizeExperience) : [],
    certifications: Array.isArray(r.certifications)
      ? r.certifications.map(normalizeCertification)
      : [],
  };
}

function normalizeJob(job: unknown) {
  const j = (job && typeof job === "object" ? job : {}) as Record<string, unknown>;
  return {
    company: str(j.company),
    aboutCompany: optionalStr(j.aboutCompany),
    title: str(j.title),
    description: str(j.description),
    link: optionalStr(j.link),
    originalLink: optionalStr(j.originalLink),
  };
}

function normalizeApplicationQuestion(item: unknown) {
  const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
  return {
    question: str(row.question),
    answer: row.answer ?? null,
    type: str(row.type) || "unknown",
    required: row.required === true,
  };
}

/** JSON-safe application for API clients (no embedded interview workflow). */
export function serializeApplication(doc: WithId<Document>) {
  const raw = doc as Record<string, unknown>;
  const schedulingInterviewId =
    typeof raw.schedulingInterviewId === "string" ? raw.schedulingInterviewId : null;
  const questions = Array.isArray(raw.questions)
    ? raw.questions.map(normalizeApplicationQuestion)
    : null;
  const coverLetter = optionalStr(raw.coverLetter);

  return {
    _id: doc._id.toString(),
    associatedProfile: oidToString(doc.associatedProfile),
    associatedJob: normalizeJob(doc.associatedJob),
    resume: normalizeResumeBody(doc.resume),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
    appliedAt: doc.appliedAt ? toIso(doc.appliedAt) : null,
    acceptedAt: doc.acceptedAt ? toIso(doc.acceptedAt) : null,
    status: typeof doc.status === "string" ? doc.status : "applying",
    bot: doc.bot === true,
    bidder: doc.bidder ? oidToString(doc.bidder) : null,
    templateId: doc.templateId ? oidToString(doc.templateId) : null,
    schedulingInterviewId,
    questions,
    coverLetter,
  };
}
