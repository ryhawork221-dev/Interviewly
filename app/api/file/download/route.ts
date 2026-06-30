import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId } from "mongodb";
import {
  applicationResumeDownloadFilename,
  generateApplicationResumePdf,
  loadResumePdfAccessContext,
  ResumePdfError,
} from "@/lib/generateResumePdf";

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const applicationId = searchParams.get("applicationId");
    const templateId = searchParams.get("templateId");

    if (!applicationId || !ObjectId.isValid(applicationId)) {
      return NextResponse.json({ error: "Valid applicationId is required" }, { status: 400 });
    }
    if (templateId && !ObjectId.isValid(templateId)) {
      return NextResponse.json({ error: "Invalid templateId" }, { status: 400 });
    }

    const db = await getDb();
    const ctx = await loadResumePdfAccessContext(db, session.user.email);
    if (!ctx) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const application = await db
      .collection(collections.applications)
      .findOne({ _id: new ObjectId(applicationId) });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    const pdfBuffer = await generateApplicationResumePdf(db, application, ctx, templateId);
    const filename = applicationResumeDownloadFilename(application);

    return new NextResponse(new Blob([new Uint8Array(pdfBuffer)], { type: "application/pdf" }), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    if (e instanceof ResumePdfError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Resume PDF download failed:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "PDF generation failed" },
      { status: 500 }
    );
  }
}
