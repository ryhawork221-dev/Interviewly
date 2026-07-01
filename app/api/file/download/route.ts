import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId } from "mongodb";
import {
  applicationResumeDownloadFilename,
  generateApplicationResumePdf,
  generateResumePdfBuffer,
  loadResumePdfAccessContext,
  resolveDefaultTemplate,
  resolveTemplateById,
  ResumePdfError,
  sanitizePdfFilename,
} from "@/lib/generateResumePdf";
import type { ResumeData } from "@/types";

function pdfResponse(buffer: Buffer, filename: string) {
  return new NextResponse(new Blob([new Uint8Array(buffer)], { type: "application/pdf" }), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

function parseOptionalTemplateId(templateId: string | null | undefined): string | undefined {
  if (!templateId) return undefined;
  if (!ObjectId.isValid(templateId)) {
    throw new ResumePdfError("Invalid templateId", 400);
  }
  return templateId;
}

async function downloadFromApplication(
  applicationId: string,
  email: string,
  templateId?: string,
  filename?: string
) {
  if (!ObjectId.isValid(applicationId)) {
    throw new ResumePdfError("Valid applicationId is required", 400);
  }

  const db = await getDb();
  const ctx = await loadResumePdfAccessContext(db, email);
  if (!ctx) throw new ResumePdfError("User not found", 404);

  const application = await db
    .collection(collections.applications)
    .findOne({ _id: new ObjectId(applicationId) });
  if (!application) throw new ResumePdfError("Application not found", 404);

  const pdfBuffer = await generateApplicationResumePdf(db, application, ctx, templateId);
  const downloadName =
    filename?.trim() || applicationResumeDownloadFilename(application);
  return pdfResponse(pdfBuffer, sanitizePdfFilename(downloadName));
}

async function downloadFromResume(
  resume: ResumeData,
  email: string,
  templateId?: string,
  filename?: string
) {
  if (!resume || typeof resume !== "object") {
    throw new ResumePdfError("Resume object is required", 400);
  }

  const db = await getDb();
  const ctx = await loadResumePdfAccessContext(db, email);
  if (!ctx) throw new ResumePdfError("User not found", 404);

  const templateString = templateId
    ? await resolveTemplateById(db, templateId, ctx)
    : await resolveDefaultTemplate(db, ctx);
  const pdfBuffer = await generateResumePdfBuffer(resume, templateString);
  const downloadName = filename?.trim() || "resume";
  return pdfResponse(pdfBuffer, sanitizePdfFilename(downloadName));
}

function handleError(e: unknown) {
  if (e instanceof ResumePdfError) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  console.error("Resume PDF download failed:", e);
  return NextResponse.json(
    { error: e instanceof Error ? e.message : "PDF generation failed" },
    { status: 500 }
  );
}

/** Saved application: ?applicationId=...&templateId=... (templateId optional — uses default) */
export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const applicationId = searchParams.get("applicationId");
    const templateId = parseOptionalTemplateId(searchParams.get("templateId"));

    if (!applicationId) {
      return NextResponse.json(
        { error: "applicationId is required for GET (use POST with resume for draft JSON)" },
        { status: 400 }
      );
    }

    return await downloadFromApplication(applicationId, session.user.email, templateId);
  } catch (e) {
    return handleError(e);
  }
}

/**
 * Draft resume JSON or saved application.
 * Body: { templateId?, applicationId?, resume?, filename? }
 * Exactly one of applicationId or resume is required.
 * templateId is optional — uses default template when omitted.
 */
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { applicationId, resume, templateId: templateIdParam, filename } = body as {
      applicationId?: string;
      resume?: ResumeData;
      templateId?: string;
      filename?: string;
    };

    const templateId = parseOptionalTemplateId(templateIdParam);
    const hasApplicationId = typeof applicationId === "string" && applicationId.length > 0;
    const hasResume = resume != null && typeof resume === "object";

    if (hasApplicationId && hasResume) {
      return NextResponse.json(
        { error: "Provide either applicationId or resume, not both" },
        { status: 400 }
      );
    }
    if (!hasApplicationId && !hasResume) {
      return NextResponse.json(
        { error: "Either applicationId or resume is required" },
        { status: 400 }
      );
    }

    if (hasApplicationId) {
      return await downloadFromApplication(
        applicationId!,
        session.user.email,
        templateId,
        filename
      );
    }

    return await downloadFromResume(resume!, session.user.email, templateId, filename);
  } catch (e) {
    return handleError(e);
  }
}
