import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId, type Document, type WithId } from "mongodb";
import { serializeInterviewer } from "@/lib/interviewerSerialize";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const db = await getDb();
    const doc = await db.collection(collections.interviewers).findOne({ _id: new ObjectId(id) });
    if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(serializeInterviewer(doc as WithId<Document>));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch interviewer" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) return NextResponse.json({ error: "Admin only" }, { status: 403 });

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const oid = new ObjectId(id);
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      location?: string;
      linkedin?: string;
      phone?: string;
    };
    const db = await getDb();
    const existing = await db.collection(collections.interviewers).findOne({ _id: oid });
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) {
      if (!String(body.name).trim()) {
        return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
      }
      update.name = String(body.name).trim();
    }
    if (body.email !== undefined) update.email = String(body.email).trim();
    if (body.location !== undefined) update.location = String(body.location).trim();
    if (body.linkedin !== undefined) update.linkedin = String(body.linkedin).trim();
    if (body.phone !== undefined) update.phone = String(body.phone).trim();

    await db.collection(collections.interviewers).updateOne({ _id: oid }, { $set: update });
    const doc = await db.collection(collections.interviewers).findOne({ _id: oid });
    return NextResponse.json(serializeInterviewer(doc as WithId<Document>));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to update interviewer" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) return NextResponse.json({ error: "Admin only" }, { status: 403 });

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const db = await getDb();
    const result = await db.collection(collections.interviewers).deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to delete interviewer" }, { status: 500 });
  }
}
