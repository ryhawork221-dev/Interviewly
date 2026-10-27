import { ObjectId, type Collection, type Document, type WithId } from "mongodb";
import { collections } from "@/lib/db";
import { todayDayKey } from "@/lib/appTimezone";
import { nextInterviewRoundForNewRow } from "@/lib/interviewHistory";
import { interviewDetailSlug, parseInterviewDetailSlug } from "@/lib/interviewSlug";
import { interviewScheduledAtMs, isInterviewPast, type InterviewScheduleFields } from "@/lib/interviewScheduledAt";
import { normalizeInterviewForStorage } from "@/lib/interviewNormalize";
import { serializeInterviewForClient } from "@/lib/interviewSerialize";
import {
  buildInterviewHistoryWithArchivedRound,
  hasScheduledSlot,
  shouldArchivePreviousInterviewRound,
} from "@/lib/interviewHistory";
import {
  validateInterviewOptionalNumericFields,
  validateInterviewScheduledNumerics,
} from "@/lib/interviewFormValidation";
import {
  INTERVIEW_TAB_STATUSES,
  INTERVIEW_WORKFLOW_STATUSES,
  applicationStatusTimestamps,
  type AssociatedJob,
  type InterviewDetails,
  type InterviewWorkflowStatus,
  type ScheduleQueueMode,
} from "@/types";
import {
  interviewHasIntervieweeAccess,
  interviewIntervieweeAccessMatch,
  loadIntervieweeAccessKeys,
  userIntervieweeIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAuth } from "../middleware";

const INTERVIEW_STATUS_SET = new Set<string>(INTERVIEW_WORKFLOW_STATUSES);

async function loadUserAccess(ctx: GraphQLContext) {
  const user = await ctx.loadUser();
  if (!user) return null;
  const isAdmin = ctx.isAdmin;
  const profileIds = userProfileIds(user as UserAccessFields);
  const intervieweeIds = userIntervieweeIds(user as UserAccessFields);
  const intervieweeAccess = await loadIntervieweeAccessKeys(ctx.db, isAdmin, intervieweeIds);
  return { isAdmin, profileIds, intervieweeAccess };
}

function canAccessProfile(isAdmin: boolean, profileIds: ObjectId[], profileOid: ObjectId): boolean {
  return isAdmin || profileIds.some((p) => p.equals(profileOid));
}

function canAccessInterview(
  isAdmin: boolean,
  profileIds: ObjectId[],
  profileOid: ObjectId,
  interviewDetails: InterviewDetails | null | undefined,
  intervieweeAccess: Awaited<ReturnType<typeof loadIntervieweeAccessKeys>>
): boolean {
  if (!canAccessProfile(isAdmin, profileIds, profileOid)) return false;
  return interviewHasIntervieweeAccess(
    intervieweeAccess,
    interviewDetails as { intervieweeId?: string; who?: string } | null | undefined
  );
}

/**
 * Past scheduled slots should move to waiting_feedback once their Eastern wall-clock
 * end time (start + duration) has passed.
 * @returns number of interviews updated
 */
async function promotePastScheduledToWaitingFeedback(
  ivColl: Collection<Document>,
  nowMs: number = Date.now()
): Promise<number> {
  const scheduled = await ivColl
    .find({ status: "scheduled" as InterviewWorkflowStatus })
    .project({ _id: 1, interview: 1 })
    .toArray();
  const ids = scheduled
    .filter((doc) =>
      isInterviewPast(
        doc.interview as {
          date?: string;
          time?: string;
          durationMinutes?: number | null | string;
        } | null | undefined,
        nowMs
      )
    )
    .map((doc) => doc._id as ObjectId);
  if (!ids.length) return 0;
  const result = await ivColl.updateMany(
    { _id: { $in: ids }, status: "scheduled" as InterviewWorkflowStatus },
    {
      $set: {
        status: "waiting_feedback" as InterviewWorkflowStatus,
        updatedAt: new Date(),
      },
    }
  );
  return result.modifiedCount;
}

export const interviewQueryResolvers = {
  interviews: requireAuth(
    async (
      _p: unknown,
      args: {
        page?: number;
        pageSize?: number;
        applicationIds?: string[];
        scheduleOnly?: boolean;
        interviewsTab?: boolean;
        dateFrom?: string;
        dateTo?: string;
        id?: string;
      },
      ctx: GraphQLContext
    ) => {
      const page = Math.max(1, args.page ?? 1);
      const applicationIds = (args.applicationIds ?? [])
        .map((id) => String(id).trim())
        .filter((id) => ObjectId.isValid(id));
      const scheduleOnly = Boolean(args.scheduleOnly);
      const interviewsTab = Boolean(args.interviewsTab);
      const dateFrom = (args.dateFrom ?? "").trim();
      const dateTo = (args.dateTo ?? "").trim();
      const interviewId = (args.id ?? "").trim();
      const pageSizeMax = interviewsTab || applicationIds.length > 0 ? 5000 : 100;
      const pageSize = Math.min(pageSizeMax, Math.max(1, args.pageSize ?? 20));

      const auth = await loadUserAccess(ctx);
      if (!auth) throw notFound("User not found");
      const { isAdmin, profileIds, intervieweeAccess } = auth;
      if (!isAdmin && !profileIds.length) return { interviews: [], total: 0 };

      const ivColl = ctx.db.collection(collections.interviews);

      const intervieweeMatch = interviewsTab
        ? interviewIntervieweeAccessMatch(intervieweeAccess)
        : null;

      const match: Record<string, unknown> = {};
      if (applicationIds.length > 0) {
        match.associatedApplication = {
          $in: applicationIds.map((id) => new ObjectId(id)),
        };
      }
      if (scheduleOnly) {
        match.status = "scheduling";
      } else if (interviewsTab) {
        match.status = { $in: [...INTERVIEW_TAB_STATUSES] };
      }
      if (interviewId && ObjectId.isValid(interviewId)) {
        match._id = new ObjectId(interviewId);
      }

      const skip = (page - 1) * pageSize;

      const profileMatch =
        isAdmin || !profileIds.length
          ? []
          : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

      const intervieweeFilterStages: Document[] =
        interviewsTab && intervieweeMatch ? [intervieweeMatch] : [];

      const dateRangeStages: Document[] =
        !match._id &&
        /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) &&
        /^\d{4}-\d{2}-\d{2}$/.test(dateTo)
          ? [
              {
                $addFields: {
                  _dayKey: {
                    $substrCP: [
                      {
                        $trim: {
                          input: { $toString: { $ifNull: ["$interview.date", ""] } },
                        },
                      },
                      0,
                      10,
                    ],
                  },
                },
              },
              {
                $match: {
                  _dayKey: { $gte: dateFrom, $lte: dateTo },
                },
              },
            ]
          : [];

      const sortStages: Document[] = interviewsTab
        ? [
            {
              $addFields: {
                _sortDate: {
                  $ifNull: [
                    { $trim: { input: { $toString: { $ifNull: ["$interview.date", ""] } } } },
                    "9999-12-31",
                  ],
                },
                _sortTime: {
                  $ifNull: [
                    { $trim: { input: { $toString: { $ifNull: ["$interview.time", ""] } } } },
                    "99:99",
                  ],
                },
              },
            },
            { $sort: { _sortDate: 1 as const, _sortTime: 1 as const, updatedAt: -1 as const } },
          ]
        : [{ $sort: { updatedAt: -1 as const } }];

      const projectShape = {
        _id: 1,
        associatedApplication: 1,
        associatedProfile: 1,
        status: 1,
        scheduleQueueMode: 1,
        interview: 1,
        recordings: 1,
        createdAt: 1,
        updatedAt: 1,
        associatedJob: "$app.associatedJob",
        applicationCreatedAt: "$app.createdAt",
      };

      const basePipeline: Document[] = [
        { $match: match },
        ...dateRangeStages,
        {
          $lookup: {
            from: collections.applications,
            localField: "associatedApplication",
            foreignField: "_id",
            as: "app",
          },
        },
        { $unwind: "$app" },
        ...profileMatch,
        ...intervieweeFilterStages,
        ...sortStages,
        { $project: projectShape },
        { $skip: skip },
        { $limit: pageSize },
      ];

      const countPipeline: Document[] = [
        { $match: match },
        ...dateRangeStages,
        {
          $lookup: {
            from: collections.applications,
            localField: "associatedApplication",
            foreignField: "_id",
            as: "app",
          },
        },
        { $unwind: "$app" },
        ...profileMatch,
        ...intervieweeFilterStages,
        { $count: "c" },
      ];

      const [rows, countRows] = await Promise.all([
        ivColl.aggregate(basePipeline).toArray(),
        ivColl.aggregate(countPipeline).toArray(),
      ]);

      const total =
        countRows[0] && typeof (countRows[0] as { c?: number }).c === "number"
          ? (countRows[0] as { c: number }).c
          : 0;

      const interviews = rows.map((doc) =>
        serializeInterviewForClient(doc as WithId<Document>, {
          associatedJob: (doc as { associatedJob?: AssociatedJob | null }).associatedJob ?? null,
          applicationCreatedAt: (doc as { applicationCreatedAt?: Date }).applicationCreatedAt ?? null,
        })
      );

      return { interviews, total };
    }
  ),

  interview: requireAuth(async (_p: unknown, args: { slug: string }, ctx: GraphQLContext) => {
    const parsed = parseInterviewDetailSlug(decodeURIComponent(args.slug));
    if (!parsed) throw badRequest("Invalid interview link");
    const interviewOid = new ObjectId(parsed.interviewId);
    const applicationOid = new ObjectId(parsed.applicationId);

    const auth = await loadUserAccess(ctx);
    if (!auth) throw notFound("User not found");
    const { isAdmin, profileIds, intervieweeAccess } = auth;
    if (!isAdmin && !profileIds.length) throw forbidden();

    const ivColl = ctx.db.collection(collections.interviews);
    const interview = await ivColl.findOne({ _id: interviewOid });
    if (!interview) throw notFound("Interview not found");
    if (!(interview.associatedApplication as ObjectId).equals(applicationOid)) {
      throw badRequest("Invalid interview link");
    }

    const application = await ctx.db.collection(collections.applications).findOne({ _id: applicationOid });
    if (!application) throw notFound("Application not found");
    const profileOid = application.associatedProfile as ObjectId;
    if (
      !canAccessInterview(
        isAdmin,
        profileIds,
        profileOid,
        interview.interview as InterviewDetails | undefined,
        intervieweeAccess
      )
    ) {
      throw forbidden();
    }

    return {
      ...serializeInterviewForClient(interview as WithId<Document>, {
        associatedJob: application.associatedJob as AssociatedJob,
        applicationCreatedAt: application.createdAt as Date,
        includeHistory: true,
      }),
      applicationId: applicationOid.toString(),
    };
  }),

  interviewsTodayCount: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const auth = await loadUserAccess(ctx);
    if (!auth) throw notFound("User not found");
    const { isAdmin, profileIds, intervieweeAccess } = auth;
    if (!isAdmin && !profileIds.length) return { count: 0, dayKey: todayDayKey() };

    const todayKey = todayDayKey();
    const nowMs = Date.now();
    const intervieweeMatch = interviewIntervieweeAccessMatch(intervieweeAccess);
    const profileMatch: Document[] =
      isAdmin || !profileIds.length
        ? []
        : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

    const pipeline: Document[] = [
      {
        $match: {
          status: "scheduled" as InterviewWorkflowStatus,
          $expr: {
            $eq: [
              { $trim: { input: { $toString: { $ifNull: ["$interview.date", ""] } } } },
              todayKey,
            ],
          },
        },
      },
      {
        $lookup: {
          from: collections.applications,
          localField: "associatedApplication",
          foreignField: "_id",
          as: "app",
        },
      },
      { $unwind: "$app" },
      ...profileMatch,
      ...(intervieweeMatch ? [intervieweeMatch] : []),
      { $project: { interview: 1 } },
    ];

    const rows = await ctx.db.collection(collections.interviews).aggregate(pipeline).toArray();
    const count = rows.filter((doc) => {
      const interview = doc.interview as
        | { date?: string; time?: string; durationMinutes?: number | null | string }
        | null
        | undefined;
      const start = interviewScheduledAtMs(interview);
      return start !== null && start >= nowMs;
    }).length;
    return { count, dayKey: todayKey };
  }),

  promotePastScheduledToWaitingFeedback: requireAuth(
    async (_p: unknown, _args: unknown, ctx: GraphQLContext) => {
      const auth = await loadUserAccess(ctx);
      if (!auth) throw notFound("User not found");
      const { isAdmin, profileIds } = auth;
      if (!isAdmin && !profileIds.length) return 0;

      const ivColl = ctx.db.collection(collections.interviews);
      return promotePastScheduledToWaitingFeedback(ivColl);
    }
  ),
};

export const interviewMutationResolvers = {
  createInterview: requireAuth(
    async (_p: unknown, args: { applicationId: string }, ctx: GraphQLContext) => {
      const applicationId = (args.applicationId ?? "").trim();
      if (!applicationId || !ObjectId.isValid(applicationId)) {
        throw badRequest("Valid applicationId is required");
      }
      const appOid = new ObjectId(applicationId);
      const auth = await loadUserAccess(ctx);
      if (!auth) throw notFound("User not found");
      const { isAdmin, profileIds } = auth;

      const application = await ctx.db.collection(collections.applications).findOne({ _id: appOid });
      if (!application) throw notFound("Application not found");
      const profileOid = application.associatedProfile as ObjectId;
      if (!canAccessProfile(isAdmin, profileIds, profileOid)) throw forbidden();

      const ivColl = ctx.db.collection(collections.interviews);
      const existing = await ivColl.findOne({
        associatedApplication: appOid,
        status: "scheduling" as InterviewWorkflowStatus,
      });

      const now = new Date();
      await ctx.db.collection(collections.applications).updateOne(
        { _id: appOid },
        {
          $set: {
            status: "accepted",
            updatedAt: now,
            ...applicationStatusTimestamps("accepted", now),
          },
        }
      );

      if (existing) {
        return {
          slug: interviewDetailSlug(appOid.toString(), existing._id.toString()),
          id: existing._id.toString(),
        };
      }

      const previous = await ivColl
        .find({
          associatedApplication: appOid,
          status: { $in: ["scheduled", "waiting_feedback"] as InterviewWorkflowStatus[] },
        })
        .project({ _id: 1, interview: 1, status: 1 })
        .toArray();
      const nowMs = now.getTime();
      const passIds = previous
        .filter((doc) => {
          if (doc.status !== "scheduled") return true;
          return isInterviewPast(doc.interview as InterviewScheduleFields | null | undefined, nowMs);
        })
        .map((doc) => doc._id as ObjectId);
      if (passIds.length) {
        await ivColl.updateMany(
          { _id: { $in: passIds } },
          { $set: { status: "pass" as InterviewWorkflowStatus, updatedAt: now } }
        );
      }

      const siblings = await ivColl
        .find({ associatedApplication: appOid })
        .project({ interview: 1, interviewHistory: 1 })
        .toArray();
      const nextRound = nextInterviewRoundForNewRow(siblings);
      const interview = normalizeInterviewForStorage({ round: nextRound });

      const result = await ivColl.insertOne({
        associatedApplication: appOid,
        associatedProfile: profileOid,
        status: "scheduling" as InterviewWorkflowStatus,
        scheduleQueueMode: "todo" as const,
        interview,
        createdAt: now,
        updatedAt: now,
      });
      return {
        slug: interviewDetailSlug(appOid.toString(), result.insertedId.toString()),
        id: result.insertedId.toString(),
      };
    }
  ),

  updateInterview: requireAuth(
    async (
      _p: unknown,
      args: {
        slug: string;
        status?: string;
        scheduleQueueMode?: ScheduleQueueMode | null;
        interview?: Record<string, unknown> | null;
        reschedule?: boolean;
      },
      ctx: GraphQLContext
    ) => {
      const parsed = parseInterviewDetailSlug(decodeURIComponent(args.slug));
      if (!parsed) throw badRequest("Invalid interview link");
      const interviewOid = new ObjectId(parsed.interviewId);
      const applicationOid = new ObjectId(parsed.applicationId);

      const auth = await loadUserAccess(ctx);
      if (!auth) throw notFound("User not found");
      const { isAdmin, profileIds, intervieweeAccess } = auth;
      if (!isAdmin && !profileIds.length) throw forbidden();

      const ivColl = ctx.db.collection(collections.interviews);
      const existing = await ivColl.findOne({ _id: interviewOid });
      if (!existing) throw notFound("Interview not found");
      if (!(existing.associatedApplication as ObjectId).equals(applicationOid)) {
        throw badRequest("Invalid interview link");
      }

      const application = await ctx.db.collection(collections.applications).findOne({ _id: applicationOid });
      if (!application) throw notFound("Application not found");
      const profileOid = application.associatedProfile as ObjectId;
      if (
        !canAccessInterview(
          isAdmin,
          profileIds,
          profileOid,
          existing.interview as InterviewDetails | undefined,
          intervieweeAccess
        )
      ) {
        throw forbidden();
      }

      const now = new Date();

      if (args.reschedule === true) {
        const otherScheduling = await ivColl.findOne({
          associatedApplication: applicationOid,
          status: "scheduling" as InterviewWorkflowStatus,
          _id: { $ne: interviewOid },
        });
        if (otherScheduling) {
          throw badRequest(
            "Another interview for this application is already in scheduling. Finish or delete it before rescheduling this one."
          );
        }

        const prevIvRaw = existing.interview;
        const prevIv =
          prevIvRaw && typeof prevIvRaw === "object" && !Array.isArray(prevIvRaw)
            ? { ...(prevIvRaw as Record<string, unknown>) }
            : {};
        const clearedBase = { ...prevIv } as Record<string, unknown>;
        delete clearedBase.date;
        delete clearedBase.time;
        delete clearedBase.durationMinutes;
        const newInterviewSub = normalizeInterviewForStorage(clearedBase);

        const insertResult = await ivColl.insertOne({
          associatedApplication: applicationOid,
          associatedProfile: profileOid,
          status: "scheduling" as InterviewWorkflowStatus,
          scheduleQueueMode: "todo" as const,
          interview: newInterviewSub,
          createdAt: now,
          updatedAt: now,
        });
        const newId = insertResult.insertedId;

        const markPrev = await ivColl.updateOne(
          { _id: interviewOid },
          {
            $set: {
              status: "rescheduled" as InterviewWorkflowStatus,
              rescheduledToInterviewId: newId,
              scheduleQueueMode: null,
              updatedAt: now,
            },
          }
        );
        if (markPrev.modifiedCount !== 1) {
          await ivColl.deleteOne({ _id: newId });
          throw new Error("Could not mark the original interview as rescheduled");
        }

        const created = await ivColl.findOne({ _id: newId });
        if (!created) throw new Error("Failed to load new interview row");
        const payload = serializeInterviewForClient(created as WithId<Document>, {
          associatedJob: application.associatedJob as AssociatedJob,
          applicationCreatedAt: application.createdAt as Date,
          includeHistory: true,
        }) as Record<string, unknown>;
        payload.applicationId = applicationOid.toString();
        payload.rescheduledFromInterviewId = interviewOid.toString();
        return payload;
      }

      const $set: Record<string, unknown> = { updatedAt: now };

      if (args.status !== undefined) {
        if (!INTERVIEW_STATUS_SET.has(args.status)) throw badRequest("Invalid status");
        $set.status = args.status as InterviewWorkflowStatus;
      }
      if (args.scheduleQueueMode !== undefined) {
        if (args.scheduleQueueMode === null) {
          $set.scheduleQueueMode = null;
        } else if (args.scheduleQueueMode === "todo" || args.scheduleQueueMode === "waiting") {
          $set.scheduleQueueMode = args.scheduleQueueMode;
        } else {
          throw badRequest("Invalid schedule queue mode");
        }
      }

      const prevIvRaw = existing.interview;
      const prevIv =
        prevIvRaw && typeof prevIvRaw === "object" && !Array.isArray(prevIvRaw)
          ? { ...(prevIvRaw as Record<string, unknown>) }
          : {};

      if (args.interview !== undefined) {
        if (args.interview !== null && typeof args.interview !== "object") {
          throw badRequest("Invalid interview payload");
        }
        const incoming = (args.interview ?? {}) as Record<string, unknown>;
        const merged = normalizeInterviewForStorage({ ...prevIv, ...incoming }) as Record<string, unknown>;
        const partialErr = validateInterviewOptionalNumericFields(merged as InterviewDetails);
        if (partialErr) throw badRequest(partialErr);
        if (shouldArchivePreviousInterviewRound(prevIv, merged)) {
          const archivedAtIso = now.toISOString();
          const priorHistory = Array.isArray(existing.interviewHistory) ? existing.interviewHistory : [];
          $set.interviewHistory = buildInterviewHistoryWithArchivedRound(priorHistory, prevIv, archivedAtIso);
        }
        $set.interview = merged;
      }

      const transitioningToScheduling =
        args.status === "scheduling" &&
        (existing.status as InterviewWorkflowStatus) !== "scheduling";

      // Returning to the schedule queue: clear slot assignment fields so leftover
      // date/time/who/platform cannot auto-promote the row back to scheduled.
      if (transitioningToScheduling) {
        const base =
          $set.interview !== undefined
            ? { ...($set.interview as Record<string, unknown>) }
            : { ...prevIv };
        base.date = null;
        base.time = null;
        base.durationMinutes = null;
        base.intervieweeId = null;
        base.who = null;
        base.platform = null;
        $set.interview = normalizeInterviewForStorage(base);
        $set.scheduleQueueMode = "todo";
      }

      const effectiveInterview = (
        $set.interview !== undefined
          ? ($set.interview as Record<string, unknown>)
          : (normalizeInterviewForStorage({ ...prevIv }) as Record<string, unknown>)
      ) as InterviewDetails;

      const statusAfterPatch =
        ($set.status as InterviewWorkflowStatus | undefined) ??
        (existing.status as InterviewWorkflowStatus);

      if (statusAfterPatch === "scheduled") {
        const schedErr = validateInterviewScheduledNumerics(effectiveInterview);
        if (schedErr) throw badRequest(schedErr);
      }

      // Auto-promote scheduling → scheduled only when the client is saving interview
      // slot fields (e.g. confirm placement). Do not promote on unrelated patches
      // such as scheduleQueueMode toggles, which previously flipped rows that still
      // had leftover date/time back to scheduled.
      if (
        statusAfterPatch === "scheduling" &&
        args.interview !== undefined &&
        hasScheduledSlot(effectiveInterview) &&
        validateInterviewScheduledNumerics(effectiveInterview) === null
      ) {
        $set.status = "scheduled";
        $set.scheduleQueueMode = null;
      }

      await ivColl.updateOne({ _id: interviewOid }, { $set });
      const updated = await ivColl.findOne({ _id: interviewOid });
      if (!updated) throw new Error("Update failed");

      return serializeInterviewForClient(updated as WithId<Document>, {
        associatedJob: application.associatedJob as AssociatedJob,
        applicationCreatedAt: application.createdAt as Date,
        includeHistory: true,
      });
    }
  ),

  deleteInterview: requireAuth(
    async (_p: unknown, args: { slug: string }, ctx: GraphQLContext) => {
      const parsed = parseInterviewDetailSlug(decodeURIComponent(args.slug));
      if (!parsed) throw badRequest("Invalid interview link");
      const interviewOid = new ObjectId(parsed.interviewId);
      const applicationOid = new ObjectId(parsed.applicationId);

      const auth = await loadUserAccess(ctx);
      if (!auth) throw notFound("User not found");
      const { isAdmin, profileIds, intervieweeAccess } = auth;
      if (!isAdmin && !profileIds.length) throw forbidden();

      const ivColl = ctx.db.collection(collections.interviews);
      const interview = await ivColl.findOne({ _id: interviewOid });
      if (!interview) throw notFound("Interview not found");
      if (!(interview.associatedApplication as ObjectId).equals(applicationOid)) {
        throw badRequest("Invalid interview link");
      }

      const application = await ctx.db.collection(collections.applications).findOne({ _id: applicationOid });
      if (!application) throw notFound("Application not found");
      const profileOid = application.associatedProfile as ObjectId;
      if (
        !canAccessInterview(
          isAdmin,
          profileIds,
          profileOid,
          interview.interview as InterviewDetails | undefined,
          intervieweeAccess
        )
      ) {
        throw forbidden();
      }

      const result = await ivColl.deleteOne({ _id: interviewOid });
      if (result.deletedCount !== 1) throw new Error("Delete failed");
      return { ok: true };
    }
  ),
};
