import { ObjectId, type Document, type WithId } from "mongodb";
import { collections } from "@/lib/db";
import { serializeApplication } from "@/lib/applicationJson";
import { resolveTemplateIdForProfile } from "@/lib/resolveApplicationTemplate";
import {
  APPLICATION_STATUSES,
  DEFAULT_APPLICATION_STATUS,
  applicationStatusTimestamps,
  type ApplicationQuestion,
  type ApplicationStatus,
  type AssociatedJob,
  type ResumeData,
} from "@/types";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAuth } from "../middleware";

const APPLICATION_STATUS_SET = new Set<string>(APPLICATION_STATUSES);

function normalizeStatus(value: unknown): ApplicationStatus | null {
  if (typeof value !== "string") return null;
  return APPLICATION_STATUS_SET.has(value) ? (value as ApplicationStatus) : null;
}

function normalizeQuestions(value: unknown): ApplicationQuestion[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const questions: ApplicationQuestion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const question = typeof row.question === "string" ? row.question.trim() : "";
    if (!question) continue;
    questions.push({
      question,
      answer:
        row.answer === undefined || row.answer === null
          ? null
          : (row.answer as ApplicationQuestion["answer"]),
      type: typeof row.type === "string" ? row.type : "unknown",
      required: row.required === true,
    });
  }
  return questions.length > 0 ? questions : undefined;
}

async function loadAppAccess(ctx: GraphQLContext) {
  const user = await ctx.loadUser();
  if (!user) throw notFound("User not found");
  const profileIds = (user.accessibleProfiles || []) as ObjectId[];
  return { profileIds };
}

const MAX_APPLICATION_BATCH = 200;

function parseApplicationObjectIds(ids: string[] | undefined): ObjectId[] {
  if (!ids?.length) return [];
  if (ids.length > MAX_APPLICATION_BATCH) {
    throw badRequest(`At most ${MAX_APPLICATION_BATCH} applications per batch`);
  }
  const oids: ObjectId[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || !ObjectId.isValid(id) || seen.has(id)) continue;
    seen.add(id);
    oids.push(new ObjectId(id));
  }
  return oids;
}

function accessibleApplicationsFilter(
  oids: ObjectId[],
  isAdmin: boolean,
  profileIds: ObjectId[]
): Document {
  const filter: Document = { _id: { $in: oids } };
  if (!isAdmin) {
    filter.associatedProfile = { $in: profileIds };
  }
  return filter;
}

export const applicationQueryResolvers = {
  applications: requireAuth(
    async (
      _p: unknown,
      args: {
        page?: number;
        pageSize?: number;
        search?: string;
        profileId?: string;
        profileIds?: string[];
        status?: string;
        statuses?: string[];
        bot?: boolean;
        createdFrom?: string;
        createdTo?: string;
        sortBy?: string;
        sortOrder?: string;
      },
      ctx: GraphQLContext
    ) => {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, args.pageSize ?? 10));
      const searchQuery = (args.search ?? "").trim();
      const profileIdParam = (args.profileId ?? "").trim();
      const profileIdList = [
        ...(args.profileIds ?? []).map((id) => id.trim()).filter(Boolean),
        ...(profileIdParam ? [profileIdParam] : []),
      ].filter((id, index, all) => ObjectId.isValid(id) && all.indexOf(id) === index);
      const statusList = [
        ...(args.statuses ?? [])
          .map((s) => normalizeStatus(s.trim()))
          .filter((s): s is ApplicationStatus => s !== null),
        ...((() => {
          const single = normalizeStatus((args.status ?? "").trim());
          return single ? [single] : [];
        })()),
      ].filter((s, index, all) => all.indexOf(s) === index);
      const sortBy = (args.sortBy ?? "updatedAt").trim() === "createdAt" ? "createdAt" : "updatedAt";
      const sortOrder = (args.sortOrder ?? "desc").trim().toLowerCase() === "asc" ? 1 : -1;

      const { profileIds } = await loadAppAccess(ctx);
      const parts: Record<string, unknown>[] = [];

      if (!ctx.isAdmin) {
        if (!profileIds.length) return { applications: [], total: 0 };
        if (profileIdList.length > 0) {
          const allowed = profileIdList
            .map((id) => new ObjectId(id))
            .filter((pid) => profileIds.some((id) => id.equals(pid)));
          if (!allowed.length) return { applications: [], total: 0 };
          parts.push({ associatedProfile: { $in: allowed } });
        } else {
          parts.push({ associatedProfile: { $in: profileIds } });
        }
      } else if (profileIdList.length > 0) {
        parts.push({
          associatedProfile: { $in: profileIdList.map((id) => new ObjectId(id)) },
        });
      }

      if (searchQuery) {
        const re = new RegExp(searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        parts.push({
          $or: [
            { "associatedJob.company": re },
            { "associatedJob.title": re },
            { "associatedJob.link": re },
          ],
        });
      }

      if (statusList.length === 1) {
        parts.push({ status: statusList[0] });
      } else if (statusList.length > 1) {
        parts.push({ status: { $in: statusList } });
      }

      if (args.bot === true) {
        parts.push({ bot: true });
      } else if (args.bot === false) {
        parts.push({ bot: { $ne: true } });
      }

      const createdFrom = args.createdFrom ? new Date(args.createdFrom) : null;
      const createdTo = args.createdTo ? new Date(args.createdTo) : null;
      const createdAtFilter: Record<string, Date> = {};
      if (createdFrom && !Number.isNaN(createdFrom.getTime())) {
        createdAtFilter.$gte = createdFrom;
      }
      if (createdTo && !Number.isNaN(createdTo.getTime())) {
        const end = new Date(createdTo);
        end.setHours(23, 59, 59, 999);
        createdAtFilter.$lte = end;
      }
      if (Object.keys(createdAtFilter).length > 0) {
        parts.push({ createdAt: createdAtFilter });
      }

      const filter: Record<string, unknown> =
        parts.length === 0 ? {} : parts.length === 1 ? parts[0]! : { $and: parts };

      const coll = ctx.db.collection(collections.applications);
      const skip = (page - 1) * pageSize;

      const pipeline: Document[] = [
        { $match: filter },
        {
          $lookup: {
            from: collections.interviews,
            let: { aid: "$_id" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$associatedApplication", "$$aid"] },
                      { $eq: ["$status", "scheduling"] },
                    ],
                  },
                },
              },
              { $limit: 1 },
              { $project: { _id: 1 } },
            ],
            as: "_schedIv",
          },
        },
        {
          $addFields: {
            schedulingInterviewId: {
              $cond: [
                { $gt: [{ $size: "$_schedIv" }, 0] },
                { $toString: { $arrayElemAt: ["$_schedIv._id", 0] } },
                null,
              ],
            },
          },
        },
        { $project: { _schedIv: 0 } },
        { $sort: { [sortBy]: sortOrder } },
        { $skip: skip },
        { $limit: pageSize },
      ];

      const [rows, total] = await Promise.all([
        coll.aggregate(pipeline).toArray(),
        coll.countDocuments(filter),
      ]);

      return {
        applications: rows.map((doc) => serializeApplication(doc as WithId<Document>)),
        total,
      };
    }
  ),

  application: requireAuth(
    async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
      if (!ObjectId.isValid(args.id)) throw badRequest("Invalid ID");
      const oid = new ObjectId(args.id);
      const { profileIds } = await loadAppAccess(ctx);
      const application = await ctx.db.collection(collections.applications).findOne({ _id: oid });
      if (!application) throw notFound("Application not found");
      const profileId = application.associatedProfile as ObjectId;
      if (!ctx.isAdmin && !profileIds.some((pid) => pid.toString() === profileId.toString())) {
        throw forbidden();
      }
      return serializeApplication(application as WithId<Document>);
    }
  ),
};

interface ApplicationInput {
  company?: string;
  title?: string;
  description?: string;
  link?: string;
  originalLink?: string;
  aboutCompany?: string;
  profileId?: string;
  resume?: ResumeData;
  status?: string;
  bot?: boolean;
  questions?: ApplicationQuestion[];
  coverLetter?: string;
}

export const applicationTypeResolvers = {
  Application: {
    bot(parent: { bot?: boolean }, _args: unknown, ctx: GraphQLContext) {
      if (!ctx.isAdmin) return false;
      return parent.bot === true;
    },
    bidder(parent: { bidder?: unknown }) {
      if (!parent.bidder) return null;
      return String(parent.bidder);
    },
  },
};

export const applicationMutationResolvers = {
  createApplication: requireAuth(
    async (_p: unknown, args: { input: ApplicationInput }, ctx: GraphQLContext) => {
      const { company, title, description, link, originalLink, aboutCompany, profileId, resume, status, bot } =
        args.input;
      if (!company?.trim() || !title?.trim()) {
        throw badRequest("Company and job title are required");
      }
      if (!profileId || !ObjectId.isValid(profileId)) throw badRequest("Valid profile is required");
      if (!resume || typeof resume !== "object") throw badRequest("Resume (JSON object) is required");
      const profileOid = new ObjectId(profileId);
      const { profileIds } = await loadAppAccess(ctx);
      if (!ctx.isAdmin && !profileIds.some((id) => id.toString() === profileId)) {
        throw forbidden("You do not have access to this profile");
      }
      const profileDoc = await ctx.db.collection(collections.profiles).findOne({ _id: profileOid });
      if (!profileDoc) throw notFound("Profile not found");
      if (bot === true && !ctx.isAdmin) {
        throw forbidden("Admin only");
      }
      const job: AssociatedJob = {
        company: company.trim(),
        aboutCompany: (aboutCompany ?? "").trim(),
        title: title.trim(),
        description: (description ?? "").trim(),
        link: (link ?? "").trim(),
        originalLink: (originalLink ?? link ?? "").trim() || undefined,
      };
      const now = new Date();
      const nextStatus = normalizeStatus(status) ?? DEFAULT_APPLICATION_STATUS;
      const appDoc: Record<string, unknown> = {
        associatedProfile: profileOid,
        associatedJob: job,
        resume,
        status: nextStatus,
        bot: bot === true,
        createdAt: now,
        updatedAt: now,
        ...applicationStatusTimestamps(nextStatus, now),
      };
      if (nextStatus === "applied" && bot !== true) {
        const actor = await ctx.loadUser();
        if (actor?._id) appDoc.bidder = actor._id;
      }
      const resolvedTemplateId = await resolveTemplateIdForProfile(ctx.db, profileDoc.templateId);
      if (resolvedTemplateId) appDoc.templateId = resolvedTemplateId;
      const result = await ctx.db.collection(collections.applications).insertOne(appDoc);
      return { id: result.insertedId.toString() };
    }
  ),

  claimNextBotApplication: requireAuth(
    async (_p: unknown, args: { profileId?: string | null }, ctx: GraphQLContext) => {
      const { profileIds } = await loadAppAccess(ctx);
      const filter: Document = { status: "applying", bot: true };
      const requested = typeof args.profileId === "string" ? args.profileId.trim() : "";
      if (requested) {
        if (!ObjectId.isValid(requested)) throw badRequest("Invalid profile ID");
        if (!ctx.isAdmin && !profileIds.some((pid) => pid.toString() === requested)) {
          throw forbidden();
        }
        filter.associatedProfile = new ObjectId(requested);
      } else if (!ctx.isAdmin) {
        if (!profileIds.length) return null;
        filter.associatedProfile = { $in: profileIds };
      }

      const claimed = await ctx.db.collection(collections.applications).findOneAndUpdate(
        filter,
        { $set: { status: "processing", updatedAt: new Date() } },
        { sort: { createdAt: 1 }, returnDocument: "after" }
      );
      if (!claimed) return null;
      return serializeApplication(claimed as WithId<Document>);
    }
  ),

  releaseBotApplication: requireAuth(async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
    if (!ObjectId.isValid(args.id)) throw badRequest("Invalid ID");
    const oid = new ObjectId(args.id);
    const { profileIds } = await loadAppAccess(ctx);
    const filter: Document = { _id: oid, status: "processing" };
    if (!ctx.isAdmin) {
      if (!profileIds.length) throw forbidden();
      filter.associatedProfile = { $in: profileIds };
    }

    await ctx.db.collection(collections.applications).updateOne(filter, {
      $set: { status: "applying", updatedAt: new Date() },
    });
    return { ok: true };
  }),

  updateApplication: requireAuth(
    async (_p: unknown, args: { id: string; input: ApplicationInput }, ctx: GraphQLContext) => {
      if (!ObjectId.isValid(args.id)) throw badRequest("Invalid ID");
      const oid = new ObjectId(args.id);
      const user = await ctx.loadUser();
      if (!user) throw notFound("User not found");
      const application = await ctx.db.collection(collections.applications).findOne({ _id: oid });
      if (!application) throw notFound("Application not found");
      const profileId = application.associatedProfile as ObjectId;
      const profileIds = (user.accessibleProfiles ?? []) as ObjectId[];
      if (!ctx.isAdmin && !profileIds.some((pid) => pid.toString() === profileId.toString())) {
        throw forbidden();
      }

      const {
        company,
        title,
        description,
        link,
        originalLink,
        aboutCompany,
        profileId: newProfileId,
        resume,
        status,
        bot,
        questions,
        coverLetter,
      } = args.input;

      const now = new Date();
      const update: {
        associatedJob?: AssociatedJob;
        resume?: ResumeData;
        updatedAt: Date;
        associatedProfile?: ObjectId;
        templateId?: ObjectId;
        status?: ApplicationStatus;
        bot?: boolean;
        bidder?: ObjectId;
        questions?: ApplicationQuestion[];
        coverLetter?: string;
        appliedAt?: Date;
        acceptedAt?: Date;
      } = { updatedAt: now };

      const hasJobPayload =
        company !== undefined || title !== undefined || resume !== undefined;
      if (hasJobPayload) {
        if (!company?.trim() || !title?.trim()) {
          throw badRequest("Company and job title are required");
        }
        if (!resume || typeof resume !== "object") throw badRequest("Resume (JSON object) is required");

        update.associatedJob = {
          company: company.trim(),
          aboutCompany: (aboutCompany ?? "").trim(),
          title: title.trim(),
          description: (description ?? "").trim(),
          link: (link ?? "").trim(),
          originalLink: (originalLink ?? link ?? "").trim() || undefined,
        };
        update.resume = resume;
      }

      if (bot !== undefined) {
        if (!ctx.isAdmin) throw forbidden("Admin only");
        update.bot = bot === true;
      }
      if (status !== undefined) {
        const normalized = normalizeStatus(status);
        if (!normalized) throw badRequest("Invalid status");
        update.status = normalized;
        Object.assign(update, applicationStatusTimestamps(normalized, now));
        const nextBot = update.bot !== undefined ? update.bot : application.bot === true;
        if (normalized === "applied" && !nextBot && user._id) {
          update.bidder = user._id as ObjectId;
        }
      }

      const normalizedQuestions = normalizeQuestions(questions);
      if (normalizedQuestions) {
        update.questions = normalizedQuestions;
      }
      if (coverLetter !== undefined) {
        const trimmed = typeof coverLetter === "string" ? coverLetter.trim() : "";
        if (trimmed) update.coverLetter = trimmed;
      }

      if (newProfileId && ObjectId.isValid(newProfileId)) {
        if (!ctx.isAdmin && !profileIds.some((id) => id.toString() === newProfileId)) {
          throw forbidden("You do not have access to this profile");
        }
        update.associatedProfile = new ObjectId(newProfileId);
        if (newProfileId !== profileId.toString()) {
          const nextProfile = await ctx.db
            .collection(collections.profiles)
            .findOne({ _id: update.associatedProfile }, { projection: { templateId: 1 } });
          const resolvedTemplateId = await resolveTemplateIdForProfile(
            ctx.db,
            nextProfile?.templateId
          );
          if (resolvedTemplateId) update.templateId = resolvedTemplateId;
        }
      }

      if (Object.keys(update).length === 1) {
        throw badRequest("Nothing to update");
      }

      await ctx.db.collection(collections.applications).updateOne({ _id: oid }, { $set: update });
      return { ok: true };
    }
  ),

  updateApplicationsStatus: requireAuth(
    async (
      _p: unknown,
      args: { ids: string[]; status?: string; bot?: boolean },
      ctx: GraphQLContext
    ) => {
      const oids = parseApplicationObjectIds(args.ids);
      if (!oids.length) throw badRequest("No valid IDs");

      const now = new Date();
      const update: {
        updatedAt: Date;
        status?: ApplicationStatus;
        bot?: boolean;
        appliedAt?: Date;
        acceptedAt?: Date;
      } = {
        updatedAt: now,
      };
      if (args.status !== undefined) {
        const normalized = normalizeStatus(args.status);
        if (!normalized) throw badRequest("Invalid status");
        update.status = normalized;
        Object.assign(update, applicationStatusTimestamps(normalized, now));
      }
      if (args.bot !== undefined) {
        if (!ctx.isAdmin) throw forbidden("Admin only");
        update.bot = args.bot === true;
      }
      if (update.status === undefined && update.bot === undefined) {
        throw badRequest("Nothing to update");
      }

      const { profileIds } = await loadAppAccess(ctx);
      const filter = accessibleApplicationsFilter(oids, ctx.isAdmin, profileIds);
      const result = await ctx.db
        .collection(collections.applications)
        .updateMany(filter, { $set: update });
      if (result.matchedCount === 0) throw notFound("Application not found");
      if (update.status === "applied") {
        const actor = await ctx.loadUser();
        if (actor?._id) {
          await ctx.db.collection(collections.applications).updateMany(
            { ...filter, bot: { $ne: true } },
            { $set: { bidder: actor._id } }
          );
        }
      }
      return { ok: true };
    }
  ),

  deleteApplications: requireAuth(
    async (_p: unknown, args: { ids: string[] }, ctx: GraphQLContext) => {
      const oids = parseApplicationObjectIds(args.ids);
      if (!oids.length) throw badRequest("No valid IDs");

      const { profileIds } = await loadAppAccess(ctx);
      const filter = accessibleApplicationsFilter(oids, ctx.isAdmin, profileIds);
      const apps = await ctx.db
        .collection(collections.applications)
        .find(filter)
        .project({ _id: 1 })
        .toArray();
      if (apps.length === 0) throw notFound("Application not found");

      const accessibleOids = apps.map((a) => a._id as ObjectId);
      await ctx.db
        .collection(collections.interviews)
        .deleteMany({ associatedApplication: { $in: accessibleOids } });
      await ctx.db
        .collection(collections.tasks)
        .deleteMany({ associatedApplication: { $in: accessibleOids } });
      await ctx.db
        .collection(collections.applications)
        .deleteMany({ _id: { $in: accessibleOids } });
      return { ok: true };
    }
  ),
};
