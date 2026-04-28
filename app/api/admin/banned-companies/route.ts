import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import {
  BANNED_COMPANIES_GLOBAL_DOC_ID,
  type BannedCompaniesGlobalDoc,
  sanitizeBannedCompaniesBody,
} from "@/lib/bannedCompanies";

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
    const doc = await db
      .collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal)
      .findOne({ _id: BANNED_COMPANIES_GLOBAL_DOC_ID }, { projection: { companies: 1 } });
    const list = Array.isArray(doc?.companies) ? doc.companies.map((x: unknown) => String(x)) : [];
    return NextResponse.json({ companies: list });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to load banned companies" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin;
    if (!isAdmin) {
      return NextResponse.json({ error: "Admin only" }, { status: 403 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const parsed = sanitizeBannedCompaniesBody(body);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const db = await getDb();
    const now = new Date();
    await db.collection<BannedCompaniesGlobalDoc>(collections.bannedCompaniesGlobal).updateOne(
      { _id: BANNED_COMPANIES_GLOBAL_DOC_ID },
      { $set: { companies: parsed.companies, updatedAt: now } },
      { upsert: true }
    );
    return NextResponse.json({ companies: parsed.companies });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to save banned companies" }, { status: 500 });
  }
}
