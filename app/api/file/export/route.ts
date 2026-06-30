import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId } from "mongodb";
import {
  generateApplicationResumePdf,
  getApplicationResumeOutputDir,
  loadResumePdfAccessContext,
  ResumePdfError,
  writeResumePdfToFile,
} from "@/lib/generateResumePdf";

const MAX_BATCH = 20;

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { applicationIds, filenames, bot } = body as {
      applicationIds?: string[];
      filenames?: string[];
      bot?: boolean;
    };

    if (!Array.isArray(applicationIds) || !applicationIds.length) {
      return NextResponse.json({ error: "applicationIds array is required" }, { status: 400 });
    }
    if (!Array.isArray(filenames) || filenames.length !== applicationIds.length) {
      return NextResponse.json(
        { error: "filenames must be an array with the same length as applicationIds" },
        { status: 400 }
      );
    }
    if (applicationIds.length > MAX_BATCH) {
      return NextResponse.json({ error: `Maximum ${MAX_BATCH} applications per request` }, { status: 400 });
    }
    for (const id of applicationIds) {
      if (!ObjectId.isValid(id)) {
        return NextResponse.json({ error: `Invalid application ID: ${id}` }, { status: 400 });
      }
    }

    const db = await getDb();
    const ctx = await loadResumePdfAccessContext(db, session.user.email);
    if (!ctx) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const outputDir = getApplicationResumeOutputDir(bot === true);
    const paths: string[] = [];

    for (let i = 0; i < applicationIds.length; i++) {
      const oid = new ObjectId(applicationIds[i]);
      const application = await db.collection(collections.applications).findOne({ _id: oid });
      if (!application) {
        return NextResponse.json({ error: `Application not found: ${applicationIds[i]}` }, { status: 404 });
      }

      const pdfBuffer = await generateApplicationResumePdf(db, application, ctx);
      const filePath = await writeResumePdfToFile(pdfBuffer, outputDir, filenames[i]);
      paths.push(filePath);
    }

    return NextResponse.json({ success: true, paths });
  } catch (e) {
    if (e instanceof ResumePdfError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Resume export failed:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Export failed" },
      { status: 500 }
    );
  }
}
