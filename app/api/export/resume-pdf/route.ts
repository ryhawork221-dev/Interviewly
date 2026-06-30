import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  generateResumePdfBuffer,
  loadResumePdfAccessContext,
  resolveTemplateById,
  ResumePdfError,
  sanitizePdfFilename,
} from "@/lib/generateResumePdf";
import type { ResumeData } from "@/types";

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const { resume, templateId: templateIdParam, filename } = body as {
      resume?: ResumeData;
      templateId?: string;
      filename?: string;
    };
    if (!resume || typeof resume !== "object") {
      return NextResponse.json({ error: "Resume object is required" }, { status: 400 });
    }
    if (!templateIdParam) {
      return NextResponse.json({ error: "Valid templateId is required" }, { status: 400 });
    }

    const db = await getDb();
    const ctx = await loadResumePdfAccessContext(db, session.user.email);
    if (!ctx) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const templateString = await resolveTemplateById(db, templateIdParam, ctx);
    const pdfBuffer = await generateResumePdfBuffer(resume, templateString);
    const safeName = sanitizePdfFilename(
      typeof filename === "string" ? filename : "resume",
      "resume"
    );

    return new NextResponse(new Blob([new Uint8Array(pdfBuffer)], { type: "application/pdf" }), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  } catch (e) {
    if (e instanceof ResumePdfError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("Export resume PDF failed:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "PDF generation failed" },
      { status: 500 }
    );
  }
}
