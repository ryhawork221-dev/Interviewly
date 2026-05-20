import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { collections, getDb } from "@/lib/db";
import { nextInterviewRoundForNewRow } from "@/lib/interviewHistory";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { normalizeInterviewForStorage } from "@/lib/interviewNormalize";
import { serializeInterviewForClient } from "@/lib/interviewSerialize";
import {
  INTERVIEW_TAB_STATUSES,
  type ApplicationStage,
  type AssociatedJob,
  type InterviewWorkflowStatus,
} from "@/types";
import { ObjectId, type Document, type WithId } from "mongodb";
import {
  interviewInterviewerAccessMatch,
  loadInterviewerAccessKeys,
  userInterviewerIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";

async function loadUserAccess(db: Awaited<ReturnType<typeof getDb>>, email: string) {
  const user = await db.collection(collections.users).findOne({ email });
  if (!user) return null;
  const isAdmin = Boolean((user as { isAdmin?: boolean }).isAdmin);
  const profileIds = userProfileIds(user as UserAccessFields);
  const interviewerIds = userInterviewerIds(user as UserAccessFields);
  const interviewerAccess = await loadInterviewerAccessKeys(db, isAdmin, interviewerIds);
  return { user, isAdmin, profileIds, interviewerAccess };
}

function assertProfileAccess(
  isAdmin: boolean,
  profileIds: ObjectId[],
  profileOid: ObjectId
): boolean {
  if (isAdmin) return true;
  return profileIds.some((p) => p.equals(profileOid));
}

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const applicationIdParam = (searchParams.get("applicationId") ?? "").trim();
    const scheduleOnly = searchParams.get("scheduleOnly") === "1";
    const interviewsTab = searchParams.get("interviewsTab") === "1";
    /** Main interviews calendar sorts ascending by date, so a low cap drops all later-dated rows from page 1. */
    const pageSizeMax = interviewsTab ? 5000 : 100;
    const pageSize = Math.min(
      pageSizeMax,
      Math.max(1, parseInt(searchParams.get("pageSize") ?? "20", 10) || 20)
    );

    const db = await getDb();
    const auth = await loadUserAccess(db, session.user.email);
    if (!auth) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { isAdmin, profileIds, interviewerAccess } = auth;

    if (!isAdmin && !profileIds.length) {
      return NextResponse.json({ interviews: [], total: 0 });
    }

    const interviewerMatch = interviewsTab
      ? interviewInterviewerAccessMatch(interviewerAccess)
      : null;

    const match: Record<string, unknown> = {};
    if (applicationIdParam && ObjectId.isValid(applicationIdParam)) {
      match.associatedApplication = new ObjectId(applicationIdParam);
    }
    if (scheduleOnly) {
      match.status = "scheduling";
    } else if (interviewsTab) {
      match.status = { $in: [...INTERVIEW_TAB_STATUSES] };
    }

    const ivColl = db.collection(collections.interviews);
    const skip = (page - 1) * pageSize;

    const profileMatch =
      isAdmin || !profileIds.length
        ? []
        : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

    const interviewerFilterStages: Document[] =
      interviewsTab && interviewerMatch ? [interviewerMatch] : [];

    const sortStages: Document[] = interviewsTab
      ? [
          {
            $addFields: {
              _sortDate: {
                $ifNull: [{ $trim: { input: { $toString: { $ifNull: ["$interview.date", ""] } } } }, "9999-12-31"],
              },
              _sortTime: {
                $ifNull: [{ $trim: { input: { $toString: { $ifNull: ["$interview.time", ""] } } } }, "99:99"],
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
      stage: 1,
      status: 1,
      scheduleQueueMode: 1,
      interview: 1,
      createdAt: 1,
      updatedAt: 1,
      associatedJob: "$app.associatedJob",
      applicationCreatedAt: "$app.createdAt",
    };

    const basePipeline: Document[] = [
      { $match: match },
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
      ...interviewerFilterStages,
      ...sortStages,
      { $project: projectShape },
      { $skip: skip },
      { $limit: pageSize },
    ];

    const countPipeline: Document[] = [
      { $match: match },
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
      ...interviewerFilterStages,
      { $count: "c" },
    ];

    const [rows, countRows] = await Promise.all([
      ivColl.aggregate(basePipeline).toArray(),
      ivColl.aggregate(countPipeline).toArray(),
    ]);

    const total = countRows[0] && typeof (countRows[0] as { c?: number }).c === "number" ? (countRows[0] as { c: number }).c : 0;

    const interviews = rows.map((doc) =>
      serializeInterviewForClient(doc as WithId<Document>, {
        associatedJob: (doc as { associatedJob?: AssociatedJob | null }).associatedJob ?? null,
        applicationCreatedAt: (doc as { applicationCreatedAt?: Date }).applicationCreatedAt ?? null,
      })
    );

    return NextResponse.json({ interviews, total });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch interviews" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const applicationId = (body as { applicationId?: string }).applicationId?.trim();
    if (!applicationId || !ObjectId.isValid(applicationId)) {
      return NextResponse.json({ error: "Valid applicationId is required" }, { status: 400 });
    }
    const appOid = new ObjectId(applicationId);
    const db = await getDb();
    const auth = await loadUserAccess(db, session.user.email);
    if (!auth) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { isAdmin, profileIds } = auth;

    const application = await db.collection(collections.applications).findOne({ _id: appOid });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    const profileOid = application.associatedProfile as ObjectId;
    if (!assertProfileAccess(isAdmin, profileIds, profileOid)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ivColl = db.collection(collections.interviews);
    const existing = await ivColl.findOne({
      associatedApplication: appOid,
      status: "scheduling" as InterviewWorkflowStatus,
    });
    if (existing) {
      return NextResponse.json({
        slug: interviewDetailSlug(appOid.toString(), existing._id.toString()),
        id: existing._id.toString(),
      });
    }

    const now = new Date();
    await ivColl.updateMany(
      {
        associatedApplication: appOid,
        status: { $in: ["scheduled", "waiting_feedback"] as InterviewWorkflowStatus[] },
      },
      { $set: { status: "pass" as InterviewWorkflowStatus, updatedAt: now } }
    );

    const siblings = await ivColl
      .find({ associatedApplication: appOid })
      .project({ interview: 1, interviewHistory: 1 })
      .toArray();
    const nextRound = nextInterviewRoundForNewRow(siblings);
    const interview = normalizeInterviewForStorage({ round: nextRound });

    const defaultStage: ApplicationStage = "intro_interview";
    const doc = {
      associatedApplication: appOid,
      associatedProfile: profileOid,
      stage: defaultStage,
      status: "scheduling" as InterviewWorkflowStatus,
      scheduleQueueMode: "todo" as const,
      interview,
      createdAt: now,
      updatedAt: now,
    };
    const result = await ivColl.insertOne(doc);
    return NextResponse.json({
      slug: interviewDetailSlug(appOid.toString(), result.insertedId.toString()),
      id: result.insertedId.toString(),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create interview" },
      { status: 500 }
    );
  }
}
