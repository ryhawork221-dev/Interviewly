import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId, type Document } from "mongodb";
import { startOfDay, startOfWeek, startOfMonth, startOfYear, subDays, subWeeks, subMonths, subYears } from "date-fns";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STAGES,
  DASHBOARD_INTERVIEW_WORKFLOW_STATUSES,
  type ApplicationStatus,
} from "@/types";
import {
  interviewerKeyAccessMatch,
  loadInterviewerAccessKeys,
  userInterviewerIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";
import {
  computeDashboardRoundCountsByInterviewer,
  DASHBOARD_INTERVIEW_ROUND_CAP,
  dashboardInterviewTotalFromWorkflowCounts,
  matchesInterviewTimingFilter,
} from "@/lib/interviewMetrics";
import type { InterviewTimingFilter } from "@/types";

const STAGE_ORDER_MONGO = [...APPLICATION_STAGES];

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = await getDb();
    const user = await db.collection(collections.users).findOne({
      email: session.user.email,
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const isAdmin = Boolean((session.user as { isAdmin?: boolean }).isAdmin);
    const profileIds = userProfileIds(user as UserAccessFields);
    const interviewerIds = userInterviewerIds(user as UserAccessFields);
    const interviewerAccess = await loadInterviewerAccessKeys(db, isAdmin, interviewerIds);
    let appFilter: { associatedProfile?: { $in: ObjectId[] } } = {};
    if (!isAdmin) {
      appFilter.associatedProfile = { $in: profileIds };
    }

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const period = searchParams.get("period") ?? "month"; // day | week | month | year
    const interviewerParam = (searchParams.get("interviewer") ?? "").trim();
    const interviewTimingRaw = searchParams.get("interviewTiming") ?? "both";
    const interviewTiming: InterviewTimingFilter = (
      ["both", "past", "upcoming"] as const
    ).includes(interviewTimingRaw as InterviewTimingFilter)
      ? (interviewTimingRaw as InterviewTimingFilter)
      : "both";

    const now = new Date();
    let rangeStart: Date;
    switch (period) {
      case "day":
        rangeStart = startOfDay(subDays(now, 1));
        break;
      case "week":
        rangeStart = startOfWeek(subWeeks(now, 1));
        break;
      case "month":
        rangeStart = startOfMonth(subMonths(now, 1));
        break;
      case "year":
        rangeStart = startOfYear(subYears(now, 1));
        break;
      default:
        rangeStart = startOfMonth(subMonths(now, 1));
    }

    let dateFilter: { createdAt?: { $gte?: Date; $lte?: Date } } = {};
    if (fromParam && toParam) {
      dateFilter.createdAt = { $gte: new Date(fromParam), $lte: new Date(toParam) };
    } else {
      dateFilter.createdAt = { $gte: rangeStart, $lte: now };
    }
    const appFilterWithDate = { ...appFilter, ...dateFilter };

    const profileQuery = isAdmin ? {} : { _id: { $in: profileIds } };

    const chartPipeline: Document[] = [
      { $match: appFilterWithDate },
      {
        $lookup: {
          from: collections.interviews,
          let: { aid: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$associatedApplication", "$$aid"] } } },
            { $project: { stage: 1 } },
          ],
          as: "ivs",
        },
      },
      {
        $addFields: {
          maxStageIdx: {
            $cond: [
              { $eq: [{ $size: "$ivs" }, 0] },
              1,
              {
                $max: {
                  $map: {
                    input: "$ivs",
                    as: "iv",
                    in: {
                      $let: {
                        vars: {
                          idx: { $indexOfArray: [STAGE_ORDER_MONGO, "$$iv.stage"] },
                        },
                        in: { $cond: [{ $gte: ["$$idx", 0] }, "$$idx", 1] },
                      },
                    },
                  },
                },
              },
            ],
          },
        },
      },
      {
        $addFields: {
          early: { $cond: [{ $lt: ["$maxStageIdx", 2] }, 1, 0] },
          advanced: { $cond: [{ $gte: ["$maxStageIdx", 2] }, 1, 0] },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          count: { $sum: 1 },
          early: { $sum: "$early" },
          advanced: { $sum: "$advanced" },
        },
      },
      { $sort: { _id: 1 } },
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
      isAdmin || !profileIds.length ? [] : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

    const dashboardWorkflowStatuses = [...DASHBOARD_INTERVIEW_WORKFLOW_STATUSES];
    const interviewerAccessMatch = interviewerKeyAccessMatch(interviewerAccess);

    let timingIdMatch: Document[] = [];
    if (interviewTiming !== "both") {
      const scoped = await db
        .collection(collections.interviews)
        .aggregate([
          ...interviewJoinStages,
          ...interviewProfileMatch,
          { $project: { _id: 1, interview: 1 } },
        ])
        .toArray();
      const nowMs = Date.now();
      const ids = scoped
        .filter((row) =>
          matchesInterviewTimingFilter(
            (row as { interview?: { date?: string; time?: string } }).interview,
            interviewTiming,
            nowMs
          )
        )
        .map((row) => row._id as ObjectId);
      timingIdMatch = [{ $match: { _id: { $in: ids } } }];
    }

    const interviewerMetricsPipeline: Document[] = [
      ...timingIdMatch,
      ...interviewJoinStages,
      ...interviewProfileMatch,
      {
        $addFields: {
          _iid: {
            $convert: {
              input: "$interview.interviewerId",
              to: "string",
              onError: "",
              onNull: "",
            },
          },
          _iwho: {
            $convert: { input: "$interview.who", to: "string", onError: "", onNull: "" },
          },
        },
      },
      {
        $addFields: {
          interviewerKey: {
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
      {
        $match: {
          $expr: { $gt: [{ $strLenCP: "$interviewerKey" }, 0] },
        },
      },
      ...(interviewerAccessMatch ? [interviewerAccessMatch] : []),
      ...(interviewerParam ? [{ $match: { interviewerKey: interviewerParam } }] : []),
      {
        $addFields: {
          groupKey: "$interviewerKey",
          _roundRaw: {
            $convert: {
              input: "$interview.round",
              to: "double",
              onError: null,
              onNull: null,
            },
          },
          _dateTrim: {
            $trim: { input: { $ifNull: [{ $toString: "$interview.date" }, ""] } },
          },
          _timeTrim: {
            $trim: { input: { $ifNull: [{ $toString: "$interview.time" }, ""] } },
          },
        },
      },
      {
        $addFields: {
          _roundFloored: {
            $cond: [
              {
                $and: [{ $ne: ["$_roundRaw", null] }, { $gte: ["$_roundRaw", 1] }],
              },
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
              {
                $min: [
                  "$_roundFloored",
                  DASHBOARD_INTERVIEW_ROUND_CAP,
                ],
              },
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
          byInterviewer: [
            {
              $group: {
                _id: "$groupKey",
                pass: { $sum: { $cond: [{ $eq: ["$status", "pass"] }, 1, 0] } },
                failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
                waiting_feedback: {
                  $sum: { $cond: [{ $eq: ["$status", "waiting_feedback"] }, 1, 0] },
                },
                scheduled: { $sum: { $cond: [{ $eq: ["$status", "scheduled"] }, 1, 0] } },
                rescheduled: { $sum: { $cond: [{ $eq: ["$status", "rescheduled"] }, 1, 0] } },
                canceled: { $sum: { $cond: [{ $eq: ["$status", "canceled"] }, 1, 0] } },
                otherWorkflow: {
                  $sum: {
                    $cond: [
                      {
                        $not: {
                          $in: ["$status", dashboardWorkflowStatuses],
                        },
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
          byInterviewerRound: [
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

    const [
      applicationsCount,
      profilesCount,
      applicationsInRange,
      applicationsByDay,
      byProfileStageRows,
      byStageGlobalRows,
      profileDocs,
      interviewerFacetResult,
      interviewerDocs,
    ] = await Promise.all([
      db.collection(collections.applications).countDocuments(appFilter),
      isAdmin
        ? db.collection(collections.profiles).countDocuments({})
        : Promise.resolve(profileIds.length),
      db.collection(collections.applications).countDocuments(appFilterWithDate),
      db.collection(collections.applications).aggregate(chartPipeline).toArray(),
      db
        .collection(collections.applications)
        .aggregate([
          { $match: appFilterWithDate },
          {
            $group: {
              _id: {
                profileId: "$associatedProfile",
                stage: {
                  $ifNull: ["$stage", { $ifNull: ["$status", "applied"] }],
                },
              },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      db
        .collection(collections.applications)
        .aggregate([
          { $match: appFilterWithDate },
          {
            $group: {
              _id: { $ifNull: ["$stage", { $ifNull: ["$status", "applied"] }] },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      db
        .collection(collections.profiles)
        .find(profileQuery)
        .project({ _id: 1, "profile.info.name": 1, detailLink: 1 })
        .toArray(),
      db.collection(collections.interviews).aggregate(interviewerMetricsPipeline).toArray(),
      db.collection(collections.interviewers).find({}).project({ _id: 1, name: 1 }).toArray(),
    ]);

    const globalByStatus = Object.fromEntries(
      APPLICATION_STATUSES.map((s) => [s, 0])
    ) as Record<ApplicationStatus, number>;
    let globalOtherStatusCount = 0;
    for (const row of byStageGlobalRows) {
      const st = String(row._id ?? "");
      const n = row.count as number;
      if (APPLICATION_STATUSES.includes(st as ApplicationStatus)) {
        globalByStatus[st as ApplicationStatus] = n;
      } else {
        globalOtherStatusCount += n;
      }
    }

    const perProfileCounts = new Map<string, Record<string, number>>();
    for (const row of byProfileStageRows) {
      const pid = (row._id as { profileId: ObjectId; stage: string }).profileId.toString();
      const st = String((row._id as { profileId: ObjectId; stage: string }).stage ?? "");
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
        const detailLink = (doc as { detailLink?: string }).detailLink;
        return {
          profileId: id,
          name,
          detailLink: typeof detailLink === "string" ? detailLink : "",
          counts,
          other,
          total,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    const statusTotalsForPie = [
      ...APPLICATION_STATUSES.map((s) => ({
        status: s,
        label: APPLICATION_STATUS_LABELS[s],
        count: globalByStatus[s],
      })),
      ...(globalOtherStatusCount > 0
        ? [{ status: "other" as const, label: "Other", count: globalOtherStatusCount }]
        : []),
    ];

    const interviewerNameById = new Map(
      interviewerDocs.map((d) => [
        (d._id as ObjectId).toString(),
        String((d as { name?: string }).name ?? "").trim() || "Unnamed",
      ])
    );

    const interviewerFacet = (interviewerFacetResult[0] ?? {}) as {
      byInterviewer?: Document[];
      byInterviewerRound?: Document[];
    };
    const interviewerMetricAggRows = interviewerFacet.byInterviewer ?? [];

    const showOtherWorkflowCol = interviewerMetricAggRows.some(
      (r) => ((r as { otherWorkflow?: number }).otherWorkflow ?? 0) > 0
    );

    const interviewerRoundRows = interviewerFacet.byInterviewerRound ?? [];
    const nowMs = Date.now();
    const roundByInterviewer = computeDashboardRoundCountsByInterviewer(
      interviewerRoundRows.map((row) => ({
        groupKey: String((row as { groupKey?: unknown }).groupKey ?? ""),
        associatedApplication: String(
          (row as { associatedApplication?: ObjectId }).associatedApplication ?? ""
        ),
        status: String((row as { status?: unknown }).status ?? ""),
        effectiveRound:
          typeof (row as { effectiveRound?: unknown }).effectiveRound === "number"
            ? ((row as { effectiveRound: number }).effectiveRound as number)
            : null,
        rescheduledToInterviewId: (row as { rescheduledToInterviewId?: unknown })
          .rescheduledToInterviewId,
        interview: (row as { interview?: { date?: string; time?: string } }).interview,
      })),
      { nowMs, roundCap: DASHBOARD_INTERVIEW_ROUND_CAP }
    );

    let globalMaxRound = 0;
    for (const v of roundByInterviewer.values()) {
      for (const rk of v.byRound.keys()) {
        if (rk > globalMaxRound) globalMaxRound = rk;
      }
    }
    globalMaxRound = Math.min(globalMaxRound, DASHBOARD_INTERVIEW_ROUND_CAP);

    const showRoundOtherCol = [...roundByInterviewer.values()].some((v) => v.other > 0);

    const interviewerMetrics = (interviewerMetricAggRows as Document[])
      .map((r) => {
        const interviewerId = String(r._id ?? "");
        const name = interviewerNameById.get(interviewerId) ?? `Unknown (${interviewerId})`;
        const rm = roundByInterviewer.get(interviewerId);
        const roundCounts = Array.from({ length: globalMaxRound }, (_, i) => rm?.byRound.get(i + 1) ?? 0);
        const pass = Number(r.pass ?? 0);
        const failed = Number(r.failed ?? 0);
        const waiting_feedback = Number(r.waiting_feedback ?? 0);
        const scheduled = Number(r.scheduled ?? 0);
        const rescheduled = Number(r.rescheduled ?? 0);
        const canceled = Number(r.canceled ?? 0);
        const otherWorkflow = Number(r.otherWorkflow ?? 0);
        const workflowTotal = dashboardInterviewTotalFromWorkflowCounts({
          pass,
          failed,
          waiting_feedback,
        });
        return {
          interviewerId,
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

    return NextResponse.json({
      applicationsCount,
      profilesCount,
      applicationsInRange,
      chart: applicationsByDay as {
        _id: string;
        count: number;
        early: number;
        advanced: number;
      }[],
      profileStatusBreakdown,
      statusTotalsForPie,
      interviewerMetrics,
      interviewerMetricsMeta: {
        showOtherWorkflowColumn: showOtherWorkflowCol,
        maxInterviewRound: globalMaxRound,
        showRoundOtherColumn: showRoundOtherCol,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
