import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { collections } from "@/lib/db";
import { ObjectId } from "mongodb";
import { compileResumeTemplate, buildResumeTemplateData } from "@/lib/handlebars";
import { renderResumeHtmlToPdf } from "@/lib/resumePdf";
import type { ResumeTemplateData, ResumeData } from "@/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid application ID" }, { status: 400 });
    }
    const oid = new ObjectId(id);
    const { searchParams } = new URL(request.url);
    const templateIdParam = searchParams.get("templateId");

    const db = await getDb();
    const user = await db.collection(collections.users).findOne({
      email: session.user.email,
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const application = await db.collection(collections.applications).findOne({ _id: oid });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    const profileId = application.associatedProfile as ObjectId;
    const userAdmin = (user as { isAdmin?: boolean }).isAdmin;
    const userProfileIds = (user.accessibleProfiles ?? []) as ObjectId[];
    if (!userAdmin && !userProfileIds.some((pid) => pid.toString() === profileId.toString())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const userTemplateIds = (user.accessibleTemplates ?? []) as ObjectId[];
    let templateId: ObjectId | undefined;
    if (templateIdParam && ObjectId.isValid(templateIdParam)) {
      const requestedId = new ObjectId(templateIdParam);
      templateId = requestedId;
      if (!userAdmin && !userTemplateIds.some((tid) => tid.toString() === requestedId.toString())) {
        return NextResponse.json({ error: "Forbidden: template not accessible" }, { status: 403 });
      }
    } else {
      if (!userAdmin && !userTemplateIds.length) {
        return NextResponse.json({ error: "No template available" }, { status: 400 });
      }
      templateId = userAdmin
        ? (await db.collection(collections.templates).findOne({}))?._id
        : userTemplateIds[0];
      if (!templateId) {
        return NextResponse.json({ error: "No template found" }, { status: 404 });
      }
    }

    if (!templateId) {
      return NextResponse.json({ error: "No template found" }, { status: 404 });
    }

    const templateDoc = await db.collection(collections.templates).findOne({ _id: templateId });
    if (!templateDoc || !(templateDoc as { template?: string }).template) {
      return NextResponse.json({ error: "Template not found" }, { status: 404 });
    }

    const templateString = (templateDoc as unknown as { template: string }).template;
    const resume = application.resume as ResumeData;
    const templateData: ResumeTemplateData = {
      info: resume.info,
      summary: resume.summary,
      skills: resume.skills,
      education: resume.education,
      experience: resume.experience,
      certifications: resume.certifications,
    };
    const data = buildResumeTemplateData(templateData);
    const htmlContent = compileResumeTemplate(templateString, data);
    const pdfBuffer = await renderResumeHtmlToPdf(htmlContent);
    const company =
      (application.associatedJob as { company?: string })?.company ?? "resume";
    const filename = `resume-${company.replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf`;

    return new NextResponse(new Blob([new Uint8Array(pdfBuffer)], { type: "application/pdf" }), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    console.error("Resume PDF generation failed:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "PDF generation failed" },
      { status: 500 }
    );
  }
}
