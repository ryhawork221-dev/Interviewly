import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { bearerToken, readDesktopProfile, requestOrigin } from "@/lib/desktopAuth";
import { collections, getDb } from "@/lib/db";
import {
  assertApplicationProfileAccess,
  loadResumePdfAccessContext,
  ResumePdfError,
} from "@/lib/generateResumePdf";
import { resumeDataToPlainText } from "@/lib/resumePlainText";
import type { ResumeData } from "@/types";

export async function GET(request: Request) {
  const token = bearerToken(request);
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const applicationId = new URL(request.url).searchParams.get("applicationId")?.trim() ?? "";
  if (!ObjectId.isValid(applicationId)) {
    return NextResponse.json({ error: "Application not found" }, { status: 400 });
  }

  try {
    const account = await readDesktopProfile(token, requestOrigin(request));
    if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const db = await getDb();
    const access = await loadResumePdfAccessContext(db, account.email);
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const application = await db.collection(collections.applications).findOne({ _id: new ObjectId(applicationId) });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    assertApplicationProfileAccess(application, access);

    const profileId = application.associatedProfile as ObjectId | undefined;
    const resumeProfile = profileId
      ? await db.collection(collections.profiles).findOne(
          { _id: profileId },
          { projection: { "profile.info.name": 1 } }
        )
      : null;
    const profileName =
      (resumeProfile as { profile?: { info?: { name?: string } } } | null)?.profile?.info?.name?.trim() || "Profile";
    const job = (application.associatedJob ?? {}) as { company?: string; description?: string };
    const resume = application.resume as ResumeData | undefined;
    const resumeText =
      resume?.info && typeof resume.info === "object" ? resumeDataToPlainText(resume).trim() : "";

    return NextResponse.json({
      company: job.company?.trim() || "Company",
      profileName,
      resume: resumeText,
      jobDescription: typeof job.description === "string" ? job.description.trim() : "",
    });
  } catch (error) {
    if (error instanceof ResumePdfError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Cuiz mode lookup failed", error);
    return NextResponse.json({ error: "Could not load the interview" }, { status: 500 });
  }
}
