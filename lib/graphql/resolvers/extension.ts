import { ObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { loadGlobalBannedCompanySet, normalizeCompanyName } from "@/lib/bannedCompanies";
import { isBotSupportedJobUrl } from "@/lib/botApplicationUrl";
import {
  findBestMatchingPendingJob,
  claimNextPendingExtensionJob,
  deletePendingJob,
  insertPendingJob,
  pendingJobDisplayName,
  pendingJobHasCompanyProfile,
  pendingJobHasDuplicateCompany,
  pendingJobToExtensionData,
  releasePendingJob,
} from "@/lib/pending-jobs";
import { DEFAULT_APPLICATION_STATUS, APPLICATION_STATUSES, type ApplicationStatus, type AssociatedJob, type ResumeData } from "@/types";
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

async function loadAppAccess(ctx: GraphQLContext) {
  const user = await ctx.loadUser();
  if (!user) throw notFound("User not found");
  const profileIds = (user.accessibleProfiles || []) as ObjectId[];
  return { user, profileIds };
}

async function requireUserId(ctx: GraphQLContext): Promise<ObjectId> {
  const user = await ctx.loadUser();
  if (!user?._id) throw forbidden();
  return user._id as ObjectId;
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
  const userId = await requireUserId(ctx).catch(() => null);

  const [dbMatch, storeMatch] = await Promise.all([
    coll.findOne(
      {
        ...scopeFilter,
        ...companyMatchFilter(companyNorm),
        associatedProfile: profileOid,
      },
      { projection: { _id: 1 } }
    ),
    userId
      ? pendingJobHasCompanyProfile(ctx.db, companyNorm, profileId, userId, ctx.isAdmin)
      : Promise.resolve(false),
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

function resolveProfileApplicationCountStatuses(
  requested: string[] | null | undefined
): ApplicationStatus[] {
  if (!requested?.length) return [...APPLICATION_STATUSES];
  const allowed = new Set<string>(APPLICATION_STATUSES);
  return requested.filter((s): s is ApplicationStatus => allowed.has(s));
}

function emptyProfileApplicationStatusCounts(
  statuses: ApplicationStatus[]
): Record<string, number> {
  return Object.fromEntries(statuses.map((s) => [s, 0]));
}

type ApplicationCountBotFilter = "all" | "bot" | "human";

function normalizeApplicationCountBotFilter(value: unknown): ApplicationCountBotFilter {
  if (value === "bot" || value === "human") return value;
  return "all";
}

export const extensionQueryResolvers = {
  extensionCheckApplication: async (
    _p: unknown,
    args: { company?: string; profileId?: string },
    ctx: GraphQLContext
  ) => {
    const profileId =
      args.profileId && ObjectId.isValid(args.profileId) ? args.profileId : null;
    return checkExtensionApplication(ctx, args.company, profileId);
  },

  profileApplicationCounts: requireAuth(
    async (
      _p: unknown,
      args: {
        profileIds: string[];
        bot?: ApplicationCountBotFilter | null;
        statuses?: string[] | null;
      },
      ctx: GraphQLContext
    ) => {
      const ids = Array.isArray(args.profileIds)
        ? [...new Set(args.profileIds.map((id) => String(id ?? "").trim()).filter(ObjectId.isValid))]
        : [];
      if (!ids.length) return [];

      const { profileIds } = await loadAppAccess(ctx);
      let allowed = ids;
      if (!ctx.isAdmin) {
        const allowedSet = new Set(profileIds.map((id) => id.toString()));
        allowed = ids.filter((id) => allowedSet.has(id));
      }
      if (!allowed.length) return [];

      const botFilter = normalizeApplicationCountBotFilter(args.bot);
      const statuses = resolveProfileApplicationCountStatuses(args.statuses);

      const match: Record<string, unknown> = {
        associatedProfile: { $in: allowed.map((id) => new ObjectId(id)) },
      };
      if (botFilter === "bot") match.bot = true;
      else if (botFilter === "human") match.bot = { $ne: true };
      if (statuses.length < APPLICATION_STATUSES.length) {
        match.status = { $in: statuses };
      }

      const rows = await ctx.db
        .collection(collections.applications)
        .aggregate<{
          _id: { profile: ObjectId; bot: boolean; status: string };
          count: number;
        }>([
          { $match: match },
          {
            $group: {
              _id: {
                profile: "$associatedProfile",
                bot: { $cond: [{ $eq: ["$bot", true] }, true, false] },
                status: "$status",
              },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray();

      const byProfile = new Map<
        string,
        { bot: Record<string, number>; human: Record<string, number> }
      >();
      for (const profileId of allowed) {
        byProfile.set(profileId, {
          bot: emptyProfileApplicationStatusCounts(statuses),
          human: emptyProfileApplicationStatusCounts(statuses),
        });
      }

      const statusSet = new Set<string>(statuses);
      for (const row of rows) {
        const profileId = row._id.profile.toString();
        const channel = row._id.bot ? "bot" : "human";
        const status = row._id.status;
        const entry = byProfile.get(profileId);
        if (!entry || !statusSet.has(status)) continue;
        entry[channel][status] = (entry[channel][status] ?? 0) + row.count;
      }

      return allowed.map((profileId) => {
        const counts = byProfile.get(profileId)!;
        const result: {
          profileId: string;
          bot?: Record<string, number>;
          human?: Record<string, number>;
        } = { profileId };
        if (botFilter === "all" || botFilter === "bot") result.bot = counts.bot;
        if (botFilter === "all" || botFilter === "human") result.human = counts.human;
        return result;
      });
    }
  ),
};

export const extensionMutationResolvers = {
  claimNextPendingJobJson: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const userId = await requireUserId(ctx);
    const { remaining, doc } = await claimNextPendingExtensionJob(ctx.db, userId, ctx.isAdmin);
    return {
      remaining,
      data: doc ? pendingJobToExtensionData(doc) : null,
      filename: doc ? pendingJobDisplayName(doc) : null,
    };
  }),

  releasePendingJobJson: requireAuth(async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
    if (!ObjectId.isValid(args.id)) throw badRequest("Invalid ID");
    const userId = await requireUserId(ctx);
    await releasePendingJob(ctx.db, new ObjectId(args.id), userId, ctx.isAdmin);
    return { ok: true };
  }),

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

      const userId = await requireUserId(ctx);

      const profileIdForCheck =
        profileId && ObjectId.isValid(profileId) ? profileId : null;
      const check = await checkExtensionApplication(ctx, company, profileIdForCheck);
      assertCanStoreJob(check);

      const companyNorm = normalizeCompanyName(company);
      const duplicateCompany = await pendingJobHasDuplicateCompany(
        ctx.db,
        companyNorm,
        userId,
        ctx.isAdmin
      );

      let profileJson: unknown = null;
      let profileOid: ObjectId | undefined;
      if (profileId && ObjectId.isValid(profileId)) {
        profileOid = new ObjectId(profileId);
        const profileDoc = await ctx.db.collection(collections.profiles).findOne({ _id: profileOid });
        if (profileDoc) {
          const doc = profileDoc as unknown as { profile?: unknown };
          if (doc.profile) profileJson = doc.profile;
        }
      }

      const storedAt = new Date();
      const doc = await insertPendingJob(ctx.db, {
        company,
        title,
        jd,
        link,
        originalLink,
        about: about || undefined,
        profileId: profileOid,
        templateId:
          templateId && ObjectId.isValid(templateId) ? new ObjectId(templateId) : undefined,
        profile: profileJson ?? undefined,
        storedAt,
        userId,
      });

      return {
        id: doc._id.toString(),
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

      const userId = await requireUserId(ctx);
      const match = await findBestMatchingPendingJob(
        ctx.db,
        incomingData,
        undefined,
        userId,
        ctx.isAdmin
      );
      if (!match) {
        throw notFound("Cannot match pending job for import");
      }

      const jobData = pendingJobToExtensionData(match);
      const company = readString(jobData.company);
      const title = readString(jobData.title);
      const profileId = readString(jobData.profileId);
      const description = readString(jobData.jd) || readString(jobData.description);
      const link = readString(jobData.link);
      const originalLink = readString(jobData.originalLink) || link;
      const aboutCompany = readString(jobData.about);
      const templateIdStr = readString(jobData.templateId);

      if (!company || !title || !profileId || !ObjectId.isValid(profileId)) {
        throw badRequest("Pending job is missing company, title, or valid profileId");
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
      const deleted = await deletePendingJob(ctx.db, match._id, userId, ctx.isAdmin);
      if (!deleted) {
        throw notFound("Pending job not found after import");
      }

      return { id: result.insertedId.toString() };
    }
  ),
};
