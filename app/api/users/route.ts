import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import bcrypt from "bcryptjs";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId } from "mongodb";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    const db = await getDb();
    const users = await db
      .collection(collections.users)
      .find({}, { projection: { password: 0 } })
      .sort({ updatedAt: -1 })
      .toArray();
    return NextResponse.json(users);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    const body = await request.json();
    const emailRaw = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!emailRaw || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }
    if (!EMAIL_RE.test(emailRaw)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }
    const db = await getDb();
    const existing = await db.collection(collections.users).findOne({ email: emailRaw });
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 400 }
      );
    }
    const hashed = await bcrypt.hash(password, 10);
    const now = new Date();
    const doc = {
      email: emailRaw,
      password: hashed,
      accessibleProfiles: [] as ObjectId[],
      accessibleTemplates: [] as ObjectId[],
      accessibleInterviewers: [] as ObjectId[],
      banned: typeof body.banned === "boolean" ? body.banned : true,
      isAdmin: typeof body.isAdmin === "boolean" ? body.isAdmin : false,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(collections.users).insertOne(doc);
    const created = await db.collection(collections.users).findOne(
      { _id: result.insertedId },
      { projection: { password: 0 } }
    );
    if (!created) {
      return NextResponse.json({ error: "Failed to load new user" }, { status: 500 });
    }
    return NextResponse.json(created);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}
