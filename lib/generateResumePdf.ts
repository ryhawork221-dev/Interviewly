import fs from "fs/promises";
import path from "path";
import type { Db, Document, ObjectId, WithId } from "mongodb";
import { ObjectId as MongoObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { compileResumeTemplate, buildResumeTemplateData } from "@/lib/handlebars";
import { renderResumeHtmlToPdf } from "@/lib/resumePdf";
import type { ResumeData, ResumeTemplateData } from "@/types";
import { isAdminRole } from "@/lib/userRole";

export interface ResumePdfAccessContext {
  isAdmin: boolean;
  accessibleProfileIds: ObjectId[];
  accessibleTemplateIds: ObjectId[];
}

export function resumeToTemplateData(resume: ResumeData): ResumeTemplateData {
  const templateData: ResumeTemplateData = {
    info: resume.info,
    summary: resume.summary,
    skills: resume.skills,
    education: resume.education,
    experience: resume.experience,
    certifications: resume.certifications,
    projects: resume.projects,
  };
  return buildResumeTemplateData(templateData);
}

export async function loadResumePdfAccessContext(
  db: Db,
  email: string
): Promise<ResumePdfAccessContext | null> {
  const user = await db.collection(collections.users).findOne({ email });
  if (!user) return null;
  const stored = user as { role?: unknown };
  return {
    isAdmin: isAdminRole(stored.role),
    accessibleProfileIds: ((user as { accessibleProfiles?: ObjectId[] }).accessibleProfiles ??
      []) as ObjectId[],
    accessibleTemplateIds: ((user as { accessibleTemplates?: ObjectId[] }).accessibleTemplates ??
      []) as ObjectId[],
  };
}

export function assertApplicationProfileAccess(
  application: WithId<Document>,
  ctx: ResumePdfAccessContext
): void {
  const profileId = application.associatedProfile as ObjectId;
  if (
    !ctx.isAdmin &&
    !ctx.accessibleProfileIds.some((pid) => pid.toString() === profileId.toString())
  ) {
    throw new ResumePdfError("Forbidden", 403);
  }
}

export function assertTemplateAccess(templateId: ObjectId, ctx: ResumePdfAccessContext): void {
  if (
    !ctx.isAdmin &&
    !ctx.accessibleTemplateIds.some((tid) => tid.toString() === templateId.toString())
  ) {
    throw new ResumePdfError("Forbidden: template not accessible", 403);
  }
}

export class ResumePdfError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "ResumePdfError";
  }
}

async function loadTemplateDoc(
  db: Db,
  templateId: ObjectId
): Promise<WithId<Document> | null> {
  const doc = await db.collection(collections.templates).findOne({ _id: templateId });
  if (!doc || !(doc as { template?: string }).template) return null;
  return doc as WithId<Document>;
}

async function findDefaultTemplateDoc(db: Db): Promise<WithId<Document> | null> {
  const defaultDoc = await db.collection(collections.templates).findOne({ default: true });
  if (defaultDoc && (defaultDoc as { template?: string }).template) {
    return defaultDoc as WithId<Document>;
  }
  return null;
}

async function findFallbackTemplateDoc(
  db: Db,
  ctx: ResumePdfAccessContext
): Promise<WithId<Document> | null> {
  if (ctx.isAdmin) {
    const doc = await db.collection(collections.templates).findOne({});
    return doc && (doc as { template?: string }).template ? (doc as WithId<Document>) : null;
  }
  if (!ctx.accessibleTemplateIds.length) return null;
  const doc = await db
    .collection(collections.templates)
    .findOne({ _id: { $in: ctx.accessibleTemplateIds } });
  return doc && (doc as { template?: string }).template ? (doc as WithId<Document>) : null;
}

/** Resolve template HTML from application templateId, else default template, else first accessible. */
export async function resolveTemplateForApplication(
  db: Db,
  application: WithId<Document>,
  ctx: ResumePdfAccessContext
): Promise<string> {
  const appTemplateId = application.templateId as ObjectId | undefined;
  if (appTemplateId) {
    assertTemplateAccess(appTemplateId, ctx);
    const doc = await loadTemplateDoc(db, appTemplateId);
    if (doc) return (doc as unknown as { template: string }).template;
  }

  const defaultDoc = await findDefaultTemplateDoc(db);
  if (defaultDoc) {
    const defaultId = defaultDoc._id as ObjectId;
    assertTemplateAccess(defaultId, ctx);
    return (defaultDoc as unknown as { template: string }).template;
  }

  const fallback = await findFallbackTemplateDoc(db, ctx);
  if (!fallback) {
    throw new ResumePdfError("No template found", 404);
  }
  assertTemplateAccess(fallback._id as ObjectId, ctx);
  return (fallback as unknown as { template: string }).template;
}

/** Default template HTML (marked default, else first accessible). */
export async function resolveDefaultTemplate(
  db: Db,
  ctx: ResumePdfAccessContext
): Promise<string> {
  const defaultDoc = await findDefaultTemplateDoc(db);
  if (defaultDoc) {
    assertTemplateAccess(defaultDoc._id as ObjectId, ctx);
    return (defaultDoc as unknown as { template: string }).template;
  }
  const fallback = await findFallbackTemplateDoc(db, ctx);
  if (!fallback) throw new ResumePdfError("No template found", 404);
  assertTemplateAccess(fallback._id as ObjectId, ctx);
  return (fallback as unknown as { template: string }).template;
}

/** Resolve template HTML by explicit template id (export endpoint). */
export async function resolveTemplateById(
  db: Db,
  templateId: string,
  ctx: ResumePdfAccessContext
): Promise<string> {
  if (!MongoObjectId.isValid(templateId)) {
    throw new ResumePdfError("Valid templateId is required", 400);
  }
  const oid = new MongoObjectId(templateId);
  assertTemplateAccess(oid, ctx);
  const doc = await loadTemplateDoc(db, oid);
  if (!doc) throw new ResumePdfError("Template not found", 404);
  return (doc as unknown as { template: string }).template;
}

export async function generateResumePdfBuffer(
  resume: ResumeData,
  templateString: string
): Promise<Buffer> {
  const data = resumeToTemplateData(resume);
  const htmlContent = compileResumeTemplate(templateString, data);
  return renderResumeHtmlToPdf(htmlContent);
}

export function sanitizePdfFilename(name: string, fallback = "resume"): string {
  const trimmed = name.trim();
  const base = (trimmed || fallback).replace(/\.pdf$/i, "");
  const safe = base.replace(/[^a-zA-Z0-9-_.]/g, "-").replace(/^-+|-+$/g, "") || fallback;
  return `${safe}.pdf`;
}

export function getApplicationResumeOutputDir(bot: boolean): string {
  const subdir = bot ? "bot" : "human";
  return path.join(process.cwd(), "data", "application", subdir);
}

export async function writeResumePdfToFile(
  pdfBuffer: Buffer,
  outputDir: string,
  filename: string
): Promise<string> {
  const safeName = sanitizePdfFilename(filename);
  await fs.mkdir(outputDir, { recursive: true });
  const absolutePath = path.join(outputDir, safeName);
  await fs.writeFile(absolutePath, pdfBuffer);
  return path.relative(process.cwd(), absolutePath).split(path.sep).join("/");
}

export function applicationResumeDownloadFilename(application: WithId<Document>): string {
  const company =
    (application.associatedJob as { company?: string } | undefined)?.company ?? "resume";
  return sanitizePdfFilename(`resume-${company}`);
}

export async function generateApplicationResumePdf(
  db: Db,
  application: WithId<Document>,
  ctx: ResumePdfAccessContext,
  templateIdOverride?: string | null
): Promise<Buffer> {
  assertApplicationProfileAccess(application, ctx);
  const resume = application.resume as ResumeData;
  if (!resume || typeof resume !== "object") {
    throw new ResumePdfError("Application has no resume", 400);
  }
  const templateString =
    templateIdOverride && MongoObjectId.isValid(templateIdOverride)
      ? await resolveTemplateById(db, templateIdOverride, ctx)
      : await resolveTemplateForApplication(db, application, ctx);
  return generateResumePdfBuffer(resume, templateString);
}
