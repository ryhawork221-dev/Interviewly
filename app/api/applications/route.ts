import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId, type Document, type WithId } from "mongodb";
import type { AssociatedJob, ResumeData } from "@/types";
import { serializeApplication } from "@/lib/applicationJson";

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") ?? "10", 10) || 10));
    const searchQuery = (searchParams.get("search") ?? "").trim();
    const profileIdParam = (searchParams.get("profileId") ?? "").trim();

    const db = await getDb();
    const user = await db.collection(collections.users).findOne({
      email: session.user.email,
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    const profileIds = (user.accessibleProfiles || []) as ObjectId[];
    const parts: Record<string, unknown>[] = [];

    if (!isAdmin) {
      if (!profileIds.length) {
        return NextResponse.json({ applications: [], total: 0 });
      }
      if (profileIdParam && ObjectId.isValid(profileIdParam)) {
        const pid = new ObjectId(profileIdParam);
        const allowed = profileIds.some((id) => id.equals(pid));
        if (!allowed) {
          return NextResponse.json({ applications: [], total: 0 });
        }
        parts.push({ associatedProfile: pid });
      } else {
        parts.push({ associatedProfile: { $in: profileIds } });
      }
    } else if (profileIdParam && ObjectId.isValid(profileIdParam)) {
      parts.push({ associatedProfile: new ObjectId(profileIdParam) });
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

    const filter: Record<string, unknown> =
      parts.length === 0 ? {} : parts.length === 1 ? parts[0]! : { $and: parts };

    const coll = db.collection(collections.applications);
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
      { $sort: { updatedAt: -1 } },
      { $skip: skip },
      { $limit: pageSize },
    ];

    const [rows, total] = await Promise.all([
      coll.aggregate(pipeline).toArray(),
      coll.countDocuments(filter),
    ]);

    return NextResponse.json({
      applications: rows.map((doc) => serializeApplication(doc as WithId<Document>)),
      total,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch applications" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const {
      company,
      title: jobTitle,
      description,
      link,
      aboutCompany,
      profileId,
      resume,
    } = body as {
      company?: string;
      title?: string;
      description?: string;
      link?: string;
      aboutCompany?: string;
      profileId?: string;
      resume?: ResumeData;
    };
    if (!company?.trim() || !jobTitle?.trim()) {
      return NextResponse.json(
        { error: "Company and job title are required" },
        { status: 400 }
      );
    }
    if (!profileId || !ObjectId.isValid(profileId)) {
      return NextResponse.json({ error: "Valid profile is required" }, { status: 400 });
    }
    if (!resume || typeof resume !== "object") {
      return NextResponse.json({ error: "Resume (JSON object) is required" }, { status: 400 });
    }
    const profileOid = new ObjectId(profileId);
    const db = await getDb();
    const user = await db.collection(collections.users).findOne({
      email: session.user.email,
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    const accessibleProfiles = (user.accessibleProfiles || []) as ObjectId[];
    if (!isAdmin && !accessibleProfiles.some((id) => id.toString() === profileId)) {
      return NextResponse.json({ error: "You do not have access to this profile" }, { status: 403 });
    }
    const profileDoc = await db.collection(collections.profiles).findOne({ _id: profileOid });
    if (!profileDoc) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }
    const job: AssociatedJob = {
      company: company.trim(),
      aboutCompany: (aboutCompany ?? "").trim(),
      title: jobTitle.trim(),
      description: (description ?? "").trim(),
      link: (link ?? "").trim(),
    };
    const now = new Date();
    const applicationDoc = {
      associatedProfile: profileOid,
      associatedJob: job,
      resume: resume as ResumeData,
      coverLetter: "",
      interestStatement: "",
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(collections.applications).insertOne(applicationDoc);
    return NextResponse.json({ id: result.insertedId.toString() });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create application" },
      { status: 500 }
    );
  }
}
