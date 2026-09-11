import { ObjectId, type Document } from "mongodb";
import {
  eachDayOfInterval,
  endOfDay,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from "date-fns";
import { collections } from "@/lib/db";
import { normalizeDetailLink } from "@/lib/profileJson";
import {
  APPLICATION_STATUSES,
  DASHBOARD_INTERVIEW_WORKFLOW_STATUSES,
  DEFAULT_APPLICATION_STATUS,
  type ApplicationStatus,
} from "@/types";
import {
  intervieweeKeyAccessMatch,
  loadIntervieweeAccessKeys,
  userIntervieweeIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";
import {
  computeDashboardRoundCountsByInterviewee,
  DASHBOARD_INTERVIEW_ROUND_CAP,
  dashboardInterviewTotalFromWorkflowCounts,
  matchesInterviewTimingFilter,
} from "@/lib/interviewMetrics";
import type { GraphQLContext } from "../context";
import { notFound } from "../errors";
import { requireAdmin, requireAuth } from "../middleware";

function bidderDisplayName(doc: { name?: unknown; email?: unknown; _id?: unknown }): string {
  const name = String(doc.name ?? "").trim();
  if (name) return name;
  const email = String(doc.email ?? "").trim();
  if (email) return email;
  return String(doc._id ?? "");
}

interface DashboardArgs {
  from?: string;
  to?: string;
  period?: string;
  profile?: string;
  bidder?: string;
}

export const dashboardQueryResolvers = {
  dashboardStats: requireAuth(async (_p: unknown, args: DashboardArgs, ctx: GraphQLContext) => {
    const user = await ctx.loadUser();
    if (!user) throw notFound("User not found");
    const isAdmin = ctx.isAdmin;
    const profileIds = userProfileIds(user as UserAccessFields);
    const intervieweeIds = userIntervieweeIds(user as UserAccessFields);
    const intervieweeAccess = await loadIntervieweeAccessKeys(ctx.db, isAdmin, intervieweeIds);
    const db = ctx.db;

    const appFilter: { associatedProfile?: { $in: ObjectId[] } } = {};
    if (!isAdmin) appFilter.associatedProfile = { $in: profileIds };

    const now = new Date();
    const defaultRangeStart = startOfMonth(subMonths(now, 1));
    const dateFilter: { createdAt?: { $gte?: Date; $lte?: Date } } = {};
    if (args.from && args.to) {
      dateFilter.createdAt = {
        $gte: startOfDay(parseISO(args.from)),
        $lte: endOfDay(parseISO(args.to)),
      };
    } else {
      dateFilter.createdAt = { $gte: defaultRangeStart, $lte: now };
    }
    const appFilterWithDate = { ...appFilter, ...dateFilter };
    const profileQuery = isAdmin ? {} : { _id: { $in: profileIds } };

    const chartMatch: Document = { ...appFilterWithDate };
    const profileParam = (args.profile ?? "").trim();
    if (profileParam && ObjectId.isValid(profileParam)) {
      const profileOid = new ObjectId(profileParam);
      if (isAdmin || profileIds.some((id) => id.toString() === profileOid.toString())) {
        chartMatch.associatedProfile = profileOid;
      } else {
        chartMatch.associatedProfile = { $in: [] };
      }
    }
    const bidderParam = (args.bidder ?? "").trim();
    if (bidderParam === "bot") {
      chartMatch.bot = true;
    } else if (bidderParam === "other") {
      const bidderUserIds = await db
        .collection(collections.users)
        .find({ role: "bidder" })
        .project({ _id: 1 })
        .toArray();
      chartMatch.bot = { $ne: true };
      chartMatch.$nor = [{ bidder: { $in: bidderUserIds.map((doc) => doc._id) } }];
    } else if (bidderParam && ObjectId.isValid(bidderParam)) {
      chartMatch.bidder = new ObjectId(bidderParam);
      chartMatch.bot = { $ne: true };
    }

    const chartPipeline: Document[] = [
      { $match: chartMatch },
      {
        $group: {
          _id: {
            day: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            status: { $ifNull: ["$status", DEFAULT_APPLICATION_STATUS] },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.day": 1 } },
    ];

    const interviewJoinStages: Document[] = [
      {
        $lookup: {
          from: collections.applications,
          localField: "associatedApplication",
          foreignField: "_id",
          as: "app",
        },
      },
      { $unwind: "$app" },
    ];
    const interviewProfileMatch: Document[] =
      isAdmin || !profileIds.length
        ? []
        : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

    const dashboardWorkflowStatuses = [...DASHBOARD_INTERVIEW_WORKFLOW_STATUSES];
    const intervieweeAccessMatch = intervieweeKeyAccessMatch(intervieweeAccess);

    const scoped = await db
      .collection(collections.interviews)
      .aggregate([...interviewJoinStages, ...interviewProfileMatch, { $project: { _id: 1, interview: 1 } }])
      .toArray();
    const nowMsForTiming = Date.now();
    const pastIds = scoped
      .filter((row) =>
        matchesInterviewTimingFilter(
          (row as { interview?: { date?: string; time?: string } }).interview,
          "past",
          nowMsForTiming
        )
      )
      .map((row) => row._id as ObjectId);
    const timingIdMatch: Document[] = [{ $match: { _id: { $in: pastIds } } }];

    const intervieweeMetricsPipeline: Document[] = [
      ...timingIdMatch,
      ...interviewJoinStages,
      ...interviewProfileMatch,
      {
        $addFields: {
          _iid: { $convert: { input: "$interview.intervieweeId", to: "string", onError: "", onNull: "" } },
          _iwho: { $convert: { input: "$interview.who", to: "string", onError: "", onNull: "" } },
        },
      },
      {
        $addFields: {
          intervieweeKey: {
            $trim: {
              input: {
                $cond: [
                  { $gt: [{ $strLenCP: { $ifNull: ["$_iid", ""] } }, 0] },
                  "$_iid",
                  { $trim: { input: { $ifNull: ["$_iwho", ""] } } },
                ],
              },
            },
          },
        },
      },
      { $match: { $expr: { $gt: [{ $strLenCP: "$intervieweeKey" }, 0] } } },
      ...(intervieweeAccessMatch ? [intervieweeAccessMatch] : []),
      {
        $addFields: {
          groupKey: "$intervieweeKey",
          _roundRaw: { $convert: { input: "$interview.round", to: "double", onError: null, onNull: null } },
          _dateTrim: { $trim: { input: { $ifNull: [{ $toString: "$interview.date" }, ""] } } },
          _timeTrim: { $trim: { input: { $ifNull: [{ $toString: "$interview.time" }, ""] } } },
        },
      },
      {
        $addFields: {
          _roundFloored: {
            $cond: [
              { $and: [{ $ne: ["$_roundRaw", null] }, { $gte: ["$_roundRaw", 1] }] },
              { $floor: "$_roundRaw" },
              null,
            ],
          },
        },
      },
      {
        $addFields: {
          effectiveRound: {
            $cond: [
              { $ne: ["$_roundFloored", null] },
              { $min: ["$_roundFloored", DASHBOARD_INTERVIEW_ROUND_CAP] },
              {
                $cond: [
                  {
                    $and: [
                      { $gt: [{ $strLenCP: "$_dateTrim" }, 0] },
                      { $gt: [{ $strLenCP: "$_timeTrim" }, 0] },
                    ],
                  },
                  1,
                  null,
                ],
              },
            ],
          },
        },
      },
      {
        $facet: {
          byInterviewee: [
            {
              $group: {
                _id: "$groupKey",
                pass: { $sum: { $cond: [{ $eq: ["$status", "pass"] }, 1, 0] } },
                failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
                waiting_feedback: { $sum: { $cond: [{ $eq: ["$status", "waiting_feedback"] }, 1, 0] } },
                scheduled: { $sum: { $cond: [{ $eq: ["$status", "scheduled"] }, 1, 0] } },
                rescheduled: { $sum: { $cond: [{ $eq: ["$status", "rescheduled"] }, 1, 0] } },
                canceled: { $sum: { $cond: [{ $eq: ["$status", "canceled"] }, 1, 0] } },
                otherWorkflow: {
                  $sum: { $cond: [{ $not: { $in: ["$status", dashboardWorkflowStatuses] } }, 1, 0] },
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
          byIntervieweeRound: [
            {
              $project: {
                groupKey: 1,
                associatedApplication: 1,
                status: 1,
                effectiveRound: 1,
                rescheduledToInterviewId: 1,
                interview: 1,
              },
            },
          ],
        },
      },
    ];

    const none: Document[] = [];
    const [
      applicationsCount,
      profilesCount,
      applicationsByDay,
      byProfileStageRows,
      profileDocs,
      intervieweeFacetResult,
      intervieweeDocs,
    ] = await Promise.all([
      isAdmin ? db.collection(collections.applications).countDocuments(appFilter) : Promise.resolve(0),
      isAdmin
        ? db.collection(collections.profiles).countDocuments({})
        : Promise.resolve(profileIds.length),
      isAdmin
        ? db.collection(collections.applications).aggregate(chartPipeline).toArray()
        : Promise.resolve(none),
      isAdmin
        ? db
            .collection(collections.applications)
            .aggregate([
              { $match: appFilter },
              {
                $group: {
                  _id: {
                    profileId: "$associatedProfile",
                    status: { $ifNull: ["$status", DEFAULT_APPLICATION_STATUS] },
                  },
                  count: { $sum: 1 },
                },
              },
            ])
            .toArray()
        : Promise.resolve(none),
      isAdmin
        ? db
            .collection(collections.profiles)
            .find(profileQuery)
            .project({ _id: 1, "profile.info.name": 1, detail: 1, detailLink: 1 })
            .toArray()
        : Promise.resolve(none),
      db.collection(collections.interviews).aggregate(intervieweeMetricsPipeline).toArray(),
      db
        .collection(collections.users)
        .find({})
        .project({ _id: 1, name: 1 })
        .toArray(),
    ]);

    const perProfileCounts = new Map<string, Record<string, number>>();
    for (const row of byProfileStageRows) {
      const pid = (row._id as { profileId: ObjectId; status: string }).profileId.toString();
      const st = String((row._id as { profileId: ObjectId; status: string }).status ?? "");
      const c = row.count as number;
      if (!perProfileCounts.has(pid)) perProfileCounts.set(pid, {});
      perProfileCounts.get(pid)![st] = c;
    }

    const profileStatusBreakdown = profileDocs
      .map((doc) => {
        const id = (doc._id as ObjectId).toString();
        const raw = perProfileCounts.get(id) ?? {};
        const counts = Object.fromEntries(
          APPLICATION_STATUSES.map((s) => [s, raw[s] ?? 0])
        ) as Record<ApplicationStatus, number>;
        const other = Object.entries(raw).reduce((sum, [k, v]) => {
          if (APPLICATION_STATUSES.includes(k as ApplicationStatus)) return sum;
          return sum + v;
        }, 0);
        const total = APPLICATION_STATUSES.reduce((acc, s) => acc + counts[s], 0) + other;
        const name =
          (doc as { profile?: { info?: { name?: string } } }).profile?.info?.name?.trim() || id;
        const detailDoc = (doc as { detail?: { color?: string } }).detail;
        const detailLink = normalizeDetailLink((doc as { detailLink?: string }).detailLink);
        return {
          profileId: id,
          name,
          detailLink,
          color: detailDoc?.color ?? null,
          counts,
          other,
          total,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    const intervieweeNameById = new Map(
      intervieweeDocs.map((d) => [
        (d._id as ObjectId).toString(),
        String((d as { name?: string }).name ?? "").trim() || "Unnamed",
      ])
    );

    const intervieweeFacet = (intervieweeFacetResult[0] ?? {}) as {
      byInterviewee?: Document[];
      byIntervieweeRound?: Document[];
    };
    const intervieweeMetricAggRows = intervieweeFacet.byInterviewee ?? [];

    const showOtherWorkflowCol = intervieweeMetricAggRows.some(
      (r) => ((r as { otherWorkflow?: number }).otherWorkflow ?? 0) > 0
    );

    const intervieweeRoundRows = intervieweeFacet.byIntervieweeRound ?? [];
    const nowMs = Date.now();
    const roundByInterviewee = computeDashboardRoundCountsByInterviewee(
      intervieweeRoundRows.map((row) => ({
        groupKey: String((row as { groupKey?: unknown }).groupKey ?? ""),
        associatedApplication: String(
          (row as { associatedApplication?: ObjectId }).associatedApplication ?? ""
        ),
        status: String((row as { status?: unknown }).status ?? ""),
        effectiveRound:
          typeof (row as { effectiveRound?: unknown }).effectiveRound === "number"
            ? ((row as { effectiveRound: number }).effectiveRound as number)
            : null,
        rescheduledToInterviewId: (row as { rescheduledToInterviewId?: unknown }).rescheduledToInterviewId,
        interview: (row as { interview?: { date?: string; time?: string } }).interview,
      })),
      { nowMs, roundCap: DASHBOARD_INTERVIEW_ROUND_CAP }
    );

    let globalMaxRound = 0;
    for (const v of roundByInterviewee.values()) {
      for (const rk of v.byRound.keys()) {
        if (rk > globalMaxRound) globalMaxRound = rk;
      }
    }
    globalMaxRound = Math.min(globalMaxRound, DASHBOARD_INTERVIEW_ROUND_CAP);

    const showRoundOtherCol = [...roundByInterviewee.values()].some((v) => v.other > 0);

    const intervieweeMetrics = (intervieweeMetricAggRows as Document[])
      .map((r) => {
        const intervieweeId = String(r._id ?? "");
        const name = intervieweeNameById.get(intervieweeId) ?? `Unknown (${intervieweeId})`;
        const rm = roundByInterviewee.get(intervieweeId);
        const roundCounts = Array.from({ length: globalMaxRound }, (_, i) => rm?.byRound.get(i + 1) ?? 0);
        const pass = Number(r.pass ?? 0);
        const failed = Number(r.failed ?? 0);
        const waiting_feedback = Number(r.waiting_feedback ?? 0);
        const scheduled = Number(r.scheduled ?? 0);
        const rescheduled = Number(r.rescheduled ?? 0);
        const canceled = Number(r.canceled ?? 0);
        const otherWorkflow = Number(r.otherWorkflow ?? 0);
        const workflowTotal = dashboardInterviewTotalFromWorkflowCounts({ pass, failed, waiting_feedback });
        return {
          intervieweeId,
          name,
          pass,
          failed,
          waiting_feedback,
          scheduled,
          rescheduled,
          canceled,
          otherWorkflow,
          total: workflowTotal,
          roundCounts,
          roundOther: rm?.other ?? 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    const chartByDay = new Map<
      string,
      {
        date: string;
        applying: number;
        applied: number;
        withheld: number;
        accepted: number;
        declinedCancelled: number;
      }
    >();
    for (const row of applicationsByDay) {
      const id = row._id as { day?: string; status?: string };
      const day = String(id?.day ?? "");
      if (!day) continue;
      const status = String(id?.status ?? DEFAULT_APPLICATION_STATUS);
      const count = Number(row.count ?? 0);
      let bucket = chartByDay.get(day);
      if (!bucket) {
        bucket = {
          date: day,
          applying: 0,
          applied: 0,
          withheld: 0,
          accepted: 0,
          declinedCancelled: 0,
        };
        chartByDay.set(day, bucket);
      }
      if (status === "applying" || status === "processing") bucket.applying += count;
      else if (status === "applied") bucket.applied += count;
      else if (status === "withheld") bucket.withheld += count;
      else if (status === "accepted") bucket.accepted += count;
      else if (status === "declined" || status === "cancelled") {
        bucket.declinedCancelled += count;
      }
    }
    const chart = [...chartByDay.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    return {
      applicationsCount,
      profilesCount,
      chart,
      profileStatusBreakdown,
      intervieweeMetrics,
      intervieweeMetricsMeta: {
        showOtherWorkflowColumn: showOtherWorkflowCol,
        maxInterviewRound: globalMaxRound,
        showRoundOtherColumn: showRoundOtherCol,
      },
    };
  }),

  bidderStats: requireAuth(async (_p: unknown, args: { from?: string; to?: string }, ctx: GraphQLContext) => {
    const user = await ctx.loadUser();
    if (!user?._id) throw notFound("User not found");
    const profileIds = userProfileIds(user as UserAccessFields);
    const now = new Date();
    const rangeStart = args.from ? startOfDay(parseISO(args.from)) : startOfDay(subDays(now, 13));
    const rangeEnd = args.to ? endOfDay(parseISO(args.to)) : now;

    const match: Document = {
      bidder: user._id,
      status: "applied",
      bot: { $ne: true },
      updatedAt: { $gte: rangeStart, $lte: rangeEnd },
    };
    if (!ctx.isAdmin) {
      match.associatedProfile = profileIds.length ? { $in: profileIds } : { $in: [] };
    }

    const profileDocs = profileIds.length
      ? await ctx.db
          .collection(collections.profiles)
          .find({ _id: { $in: profileIds } })
          .project({ "profile.info.name": 1, "detail.firstName": 1, "detail.lastName": 1, "detail.color": 1 })
          .toArray()
      : [];

    const profiles = profileDocs.map((doc) => {
      const infoName = String((doc as { profile?: { info?: { name?: string } } }).profile?.info?.name ?? "").trim();
      const detail = (doc as { detail?: { firstName?: string; lastName?: string; color?: string } }).detail;
      const detailName = [detail?.firstName, detail?.lastName].filter(Boolean).join(" ").trim();
      return {
        profileId: String(doc._id),
        name: infoName || detailName || String(doc._id),
        color: typeof detail?.color === "string" ? detail.color : null,
      };
    });

    const grouped = await ctx.db
      .collection(collections.applications)
      .aggregate<{ _id: { day: string; profileId: ObjectId }; count: number }>([
        { $match: match },
        {
          $group: {
            _id: {
              day: { $dateToString: { format: "%Y-%m-%d", date: "$updatedAt" } },
              profileId: "$associatedProfile",
            },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray();

    const byDay = new Map<string, Map<string, number>>();
    let total = 0;
    for (const row of grouped) {
      const day = String(row._id?.day ?? "");
      const profileId = String(row._id?.profileId ?? "");
      const count = Number(row.count ?? 0);
      if (!day || !profileId) continue;
      total += count;
      let dayMap = byDay.get(day);
      if (!dayMap) {
        dayMap = new Map();
        byDay.set(day, dayMap);
      }
      dayMap.set(profileId, (dayMap.get(profileId) ?? 0) + count);
    }

    const days =
      rangeStart.getTime() <= rangeEnd.getTime()
        ? eachDayOfInterval({ start: rangeStart, end: rangeEnd })
        : [];
    const points = days.map((day) => {
      const date = format(day, "yyyy-MM-dd");
      const dayMap = byDay.get(date);
      const profileCounts = profiles.map((p) => ({
        profileId: p.profileId,
        count: dayMap?.get(p.profileId) ?? 0,
      }));
      const dayTotal = profileCounts.reduce((sum, p) => sum + p.count, 0);
      return { date, total: dayTotal, profiles: profileCounts };
    });

    return { total, profiles, points };
  }),

  bidderOptions: requireAdmin(async (_p: unknown, _args: unknown, ctx: GraphQLContext) => {
    const docs = await ctx.db
      .collection(collections.users)
      .find({ role: "bidder" })
      .project({ name: 1, email: 1 })
      .sort({ name: 1, email: 1 })
      .toArray();
    return docs.map((doc) => ({
      _id: String(doc._id),
      name: bidderDisplayName(doc),
    }));
  }),
};
