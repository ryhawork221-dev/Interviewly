import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import type { Document, WithId } from "mongodb";
import { serializeInterviewer } from "@/lib/interviewerSerialize";
import { userInterviewerIds, type UserAccessFields } from "@/lib/userAccess";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = await getDb();
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    let query: Record<string, unknown> = {};
    if (!isAdmin) {
      const user = await db.collection(collections.users).findOne({
        email: session.user.email.toLowerCase(),
      });
      const ids = user
        ? userInterviewerIds(user as UserAccessFields)
        : [];
      if (!ids.length) {
        return NextResponse.json([]);
      }
      query = { _id: { $in: ids } };
    }
    const rows = await db
      .collection(collections.interviewers)
      .find(query)
      .sort({ name: 1 })
      .toArray();
    return NextResponse.json(rows.map((d) => serializeInterviewer(d as WithId<Document>)));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch interviewers" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) return NextResponse.json({ error: "Admin only" }, { status: 403 });

    const body = (await request.json()) as {
      name?: string;
      email?: string;
      location?: string;
      linkedin?: string;
      phone?: string;
    };
    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    const now = new Date();
    const doc = {
      name: body.name.trim(),
      email: (body.email ?? "").trim(),
      location: (body.location ?? "").trim(),
      linkedin: (body.linkedin ?? "").trim(),
      phone: (body.phone ?? "").trim(),
      createdAt: now,
      updatedAt: now,
    };
    const db = await getDb();
    const result = await db.collection(collections.interviewers).insertOne(doc);
    const inserted = await db.collection(collections.interviewers).findOne({ _id: result.insertedId });
    return NextResponse.json(serializeInterviewer(inserted as WithId<Document>));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to create interviewer" }, { status: 500 });
  }
}
