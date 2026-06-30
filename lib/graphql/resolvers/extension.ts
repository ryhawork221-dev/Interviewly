import { ObjectId } from "mongodb";
import { promises as fs } from "fs";
import path from "path";
import { collections } from "@/lib/db";
import { loadGlobalBannedCompanySet, normalizeCompanyName } from "@/lib/bannedCompanies";
import { isBotSupportedJobUrl } from "@/lib/botApplicationUrl";
import {
  ensureExtensionStorageDirExists,
  findBestMatchingJobJsonFile,
  hasEmptyProfileTitle,
  isDuplicateCompanyInStore,
  jobJsonStoreHasCompanyProfile,
  listTopLevelJsonFiles,
  safeJobJsonFilename,
} from "@/lib/extension-job-json";
import { DEFAULT_APPLICATION_STATUS, type AssociatedJob, type ResumeData } from "@/types";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAuth } from "../middleware";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function companyMatchFilter(companyNorm: string): Record<string, unknown> {
  return {
    "associatedJob.company": {
      $regex: new RegExp(`^${escapeRegex(companyNorm)}$`, "i"),
    },
  };
}

async function buildApplicationScopeFilter(ctx: GraphQLContext): Promise<Record<string, unknown>> {
  if (!ctx.email) return {};
  const user = await ctx.loadUser();
  if (!user || ctx.isAdmin) return {};
  const accessibleProfileIds = (user.accessibleProfiles || []) as ObjectId[];
  return {
    associatedProfile: accessibleProfileIds.length ? { $in: accessibleProfileIds } : { $in: [] },
  };
}

function filePathBasename(filePath: string): string {
  const parts = filePath.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? filePath;
}

async function loadAppAccess(ctx: GraphQLContext) {
  const user = await ctx.loadUser();
  if (!user) throw notFound("User not found");
  const profileIds = (user.accessibleProfiles || []) as ObjectId[];
  return { profileIds };
}

export interface ExtensionApplicationCheck {
  profileUsedForCompany: boolean;
  profileUsedForCompanyInStore: boolean;
  companyBanned: boolean;
}

async function checkExtensionApplication(
  ctx: GraphQLContext,
  company: string | undefined,
  profileId: string | null
): Promise<ExtensionApplicationCheck> {
  const companyNorm = company ? normalizeCompanyName(company) : "";
  if (!companyNorm) {
    return {
      profileUsedForCompany: false,
      profileUsedForCompanyInStore: false,
      companyBanned: false,
    };
  }

  const bannedSet = await loadGlobalBannedCompanySet(ctx.db);
  const companyBanned = bannedSet.has(companyNorm);
  if (companyBanned || !profileId) {
    return {
      profileUsedForCompany: false,
      profileUsedForCompanyInStore: false,
      companyBanned,
    };
  }

  const scopeFilter = await buildApplicationScopeFilter(ctx);
  const coll = ctx.db.collection(collections.applications);
  const profileOid = new ObjectId(profileId);
  const storageDir = await ensureExtensionStorageDirExists();

  const [dbMatch, storeMatch] = await Promise.all([
    coll.findOne(
      {
        ...scopeFilter,
        ...companyMatchFilter(companyNorm),
        associatedProfile: profileOid,
      },
      { projection: { _id: 1 } }
    ),
    jobJsonStoreHasCompanyProfile(storageDir, companyNorm, profileId),
  ]);

  return {
    profileUsedForCompany: dbMatch != null,
    profileUsedForCompanyInStore: storeMatch,
    companyBanned,
  };
}

function assertCanStoreJob(check: ExtensionApplicationCheck): void {
  if (check.companyBanned) {
    throw badRequest("Company is banned.");
  }
  if (check.profileUsedForCompany) {
    throw badRequest("Application for this company and profile already exists.");
  }
  if (check.profileUsedForCompanyInStore) {
    throw badRequest("A job for this company and profile already exists in storage.");
  }
}

export const extensionQueryResolvers = {
  extensionPendingJobJson: requireAuth(async (_p: unknown, _a: unknown, _ctx: GraphQLContext) => {
    const storageDir = await ensureExtensionStorageDirExists();
    const files = await listTopLevelJsonFiles(storageDir);

    const pending: Array<{ filePath: string; data: Record<string, unknown> }> = [];
    for (const filePath of files) {
      try {
        const raw = await fs.readFile(filePath, "utf8");
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (hasEmptyProfileTitle(parsed)) {
          pending.push({ filePath, data: parsed });
        }
      } catch {
        // ignore malformed files
      }
    }

    const first = pending[0];
    return {
      remaining: pending.length,
      data: first?.data ?? null,
      filename: first ? filePathBasename(first.filePath) : null,
    };
  }),

  extensionCheckApplication: async (
    _p: unknown,
    args: { company?: string; profileId?: string },
    ctx: GraphQLContext
  ) => {
    const profileId =
      args.profileId && ObjectId.isValid(args.profileId) ? args.profileId : null;
    return checkExtensionApplication(ctx, args.company, profileId);
  },
};

export const extensionMutationResolvers = {
  extensionStoreJob: requireAuth(
    async (
      _p: unknown,
      args: {
        input: {
          company: string;
          title: string;
          jd: string;
          link: string;
          originalLink?: string;
          about?: string;
          profileId?: string;
          templateId?: string;
        };
      },
      ctx: GraphQLContext
    ) => {
      const company = readString(args.input.company);
      const title = readString(args.input.title);
      const jd = readString(args.input.jd);
      const link = readString(args.input.link);
      const originalLink = readString(args.input.originalLink) || link;
      const about = readString(args.input.about);
      const profileId = readString(args.input.profileId);
      const templateId = readString(args.input.templateId);

      if (!company || !title || !jd || !link) {
        throw badRequest("Company, title, JD, and link are required");
      }

      const profileIdForCheck =
        profileId && ObjectId.isValid(profileId) ? profileId : null;
      const check = await checkExtensionApplication(ctx, company, profileIdForCheck);
      assertCanStoreJob(check);

      const companyNorm = normalizeCompanyName(company);
      const storageDir = await ensureExtensionStorageDirExists();

      const duplicateCompany = await isDuplicateCompanyInStore(storageDir, companyNorm);

      let profileJson: unknown = null;
      if (profileId && ObjectId.isValid(profileId)) {
        const profileDoc = await ctx.db
          .collection(collections.profiles)
          .findOne({ _id: new ObjectId(profileId) });
        if (profileDoc) {
          const doc = profileDoc as unknown as { profile?: unknown };
          if (doc.profile) profileJson = doc.profile;
        }
      }

      const timestamp = Date.now();
      const filename = `${timestamp}_${safeJobJsonFilename(company)}.json`;
      const filePath = path.join(storageDir, filename);
      const storedAt = new Date().toISOString();
      const toWrite: Record<string, unknown> = {
        company,
        title,
        jd,
        link,
        originalLink,
        about,
        profileId: profileId || undefined,
        templateId: templateId || undefined,
        profile: profileJson,
        _storedAt: storedAt,
        _userId: ctx.email,
        ...(duplicateCompany ? { _duplicateCompany: true } : {}),
      };
      await fs.writeFile(filePath, JSON.stringify(toWrite, null, 2), "utf8");

      return {
        file: filePath,
        duplicateCompany,
      };
    }
  ),

  extensionImportJobJson: requireAuth(
    async (
      _p: unknown,
      args: { input: { data: unknown; resume: unknown } },
      ctx: GraphQLContext
    ) => {
      const incomingData = isObject(args.input.data) ? args.input.data : null;
      if (!incomingData) throw badRequest("data is required");

      if (!isObject(args.input.resume)) {
        throw badRequest("resume must be an object");
      }
      const resumeRaw = args.input.resume as Record<string, unknown>;
      if (!isObject(resumeRaw.info)) {
        throw badRequest("resume.info is required");
      }
      const resume = args.input.resume as unknown as ResumeData;

      const storageDir = await ensureExtensionStorageDirExists();
      const match = await findBestMatchingJobJsonFile(storageDir, incomingData);
      if (!match) {
        throw notFound("Cannot match job json file for import");
      }

      const { filePath, data: jobData } = match;
      const company = readString(jobData.company);
      const title = readString(jobData.title);
      const profileId = readString(jobData.profileId);
      const description = readString(jobData.jd) || readString(jobData.description);
      const link = readString(jobData.link);
      const originalLink = readString(jobData.originalLink) || link;
      const aboutCompany = readString(jobData.about);
      const templateIdStr = readString(jobData.templateId);

      if (!company || !title || !profileId || !ObjectId.isValid(profileId)) {
        throw badRequest("Job JSON is missing company, title, or valid profileId");
      }

      const profileOid = new ObjectId(profileId);
      const { profileIds } = await loadAppAccess(ctx);
      if (!ctx.isAdmin && !profileIds.some((id) => id.toString() === profileId)) {
        throw forbidden("You do not have access to this profile");
      }

      const profileDoc = await ctx.db.collection(collections.profiles).findOne({ _id: profileOid });
      if (!profileDoc) throw notFound("Profile not found");

      const existing = await ctx.db.collection(collections.applications).findOne({
        "associatedJob.company": {
          $regex: new RegExp(`^${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
        },
        associatedProfile: profileOid,
      });
      if (existing) {
        throw badRequest("Application for this company and profile already exists");
      }

      const job: AssociatedJob = {
        company,
        aboutCompany,
        title,
        description,
        link,
        originalLink: originalLink || link,
      };

      const now = new Date();
      const appDoc: Record<string, unknown> = {
        associatedProfile: profileOid,
        associatedJob: job,
        resume,
        coverLetter: "",
        interestStatement: "",
        status: DEFAULT_APPLICATION_STATUS,
        bot: isBotSupportedJobUrl(originalLink || link),
        createdAt: now,
        updatedAt: now,
      };

      if (templateIdStr && ObjectId.isValid(templateIdStr)) {
        const templateOid = new ObjectId(templateIdStr);
        const templateDoc = await ctx.db.collection(collections.templates).findOne({ _id: templateOid });
        if (templateDoc) {
          appDoc.templateId = templateOid;
        }
      }

      const result = await ctx.db.collection(collections.applications).insertOne(appDoc);
      await fs.unlink(filePath);

      return { id: result.insertedId.toString() };
    }
  ),
};
