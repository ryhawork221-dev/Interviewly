import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { todayDayKey } from "@/lib/appTimezone";
import { collections, getDb } from "@/lib/db";
import type { Document } from "mongodb";
import {
  interviewInterviewerAccessMatch,
  loadInterviewerAccessKeys,
  userInterviewerIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = await getDb();
    const user = await db.collection(collections.users).findOne({ email: session.user.email });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const isAdmin = Boolean((user as { isAdmin?: boolean }).isAdmin);
    const profileIds = userProfileIds(user as UserAccessFields);
    const interviewerIds = userInterviewerIds(user as UserAccessFields);
    const interviewerAccess = await loadInterviewerAccessKeys(db, isAdmin, interviewerIds);

    if (!isAdmin && !profileIds.length) {
      return NextResponse.json({ count: 0, dayKey: todayDayKey() });
    }

    const todayKey = todayDayKey();
    const interviewerMatch = interviewInterviewerAccessMatch(interviewerAccess);
    const profileMatch: Document[] =
      isAdmin || !profileIds.length
        ? []
        : [{ $match: { "app.associatedProfile": { $in: profileIds } } }];

    const pipeline: Document[] = [
      {
        $match: {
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
      ...(interviewerMatch ? [interviewerMatch] : []),
      { $count: "c" },
    ];

    const rows = await db.collection(collections.interviews).aggregate(pipeline).toArray();
    const count =
      rows[0] && typeof (rows[0] as { c?: number }).c === "number"
        ? (rows[0] as { c: number }).c
        : 0;

    return NextResponse.json({ count, dayKey: todayKey });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch today interview count" }, { status: 500 });
  }
}
