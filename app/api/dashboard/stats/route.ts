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
  type ApplicationStatus,
} from "@/types";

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
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    const profileIds = (user.accessibleProfiles || []) as ObjectId[];
    let appFilter: { associatedProfile?: { $in: ObjectId[] } } = {};
    if (!isAdmin) {
      appFilter.associatedProfile = { $in: profileIds };
    }

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const period = searchParams.get("period") ?? "month"; // day | week | month | year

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

    const [
      applicationsCount,
      profilesCount,
      applicationsInRange,
      applicationsByDay,
      byProfileStageRows,
      byStageGlobalRows,
      profileDocs,
    ] = await Promise.all([
      db.collection(collections.applications).countDocuments(appFilter),
      isAdmin
        ? db.collection(collections.profiles).countDocuments({})
        : Promise.resolve(profileIds.length),
      db.collection(collections.applications).countDocuments(appFilterWithDate),
      db.collection(collections.applications).aggregate(chartPipeline).toArray(),
      db
        .collection(collections.interviews)
        .aggregate([
          ...interviewJoinStages,
          ...interviewProfileMatch,
          {
            $group: {
              _id: {
                profileId: "$app.associatedProfile",
                stage: { $ifNull: ["$stage", "applied"] },
              },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      db
        .collection(collections.interviews)
        .aggregate([
          ...interviewJoinStages,
          ...interviewProfileMatch,
          { $group: { _id: { $ifNull: ["$stage", "applied"] }, count: { $sum: 1 } } },
        ])
        .toArray(),
      db
        .collection(collections.profiles)
        .find(profileQuery)
        .project({ _id: 1, "profile.info.name": 1, detailLink: 1 })
        .toArray(),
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
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
