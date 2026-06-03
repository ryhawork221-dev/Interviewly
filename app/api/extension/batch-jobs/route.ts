import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { collections, getDb } from "@/lib/db";
import { cleanupBatchJobs, getLatestBatchJobs, removeBatchJob, type BatchJobRef } from "@/lib/batch-jobs";
import { ObjectId } from "mongodb";

function mapJob(j: Awaited<ReturnType<typeof getLatestBatchJobs>>["jobs"][number]) {
  return {
    index: j.index,
    profileName: j.profileName,
    link: j.link,
    company: j.company,
    title: j.title,
    jobJsonFile: j.jobJsonFile,
    pdfOriginalName: j.pdfOriginalName,
    pdfRenamedTo: j.pdfRenamedTo,
    pdfValidated: j.pdfValidated,
    pdfRenameSkippedReason: j.pdfRenameSkippedReason,
    job: j.job,
  };
}

function parseCleanupJobs(raw: unknown): BatchJobRef[] {
  if (!Array.isArray(raw)) return [];
  const out: BatchJobRef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const batchKey = typeof o.batchKey === "string" ? o.batchKey.trim() : "";
    const profileName = typeof o.profileName === "string" ? o.profileName.trim() : "";
    const link = typeof o.link === "string" ? o.link.trim() : "";
    if (!batchKey || !profileName || !link) continue;
    out.push({
      batchKey,
      profileName,
      link,
      jobJsonFile: typeof o.jobJsonFile === "string" ? o.jobJsonFile : undefined,
      pdfRenamedTo: typeof o.pdfRenamedTo === "string" ? o.pdfRenamedTo : null,
    });
  }
  return out;
}

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const count = Math.min(20, Math.max(1, Number.parseInt(searchParams.get("count") ?? "5", 10) || 5));
    const rename = searchParams.get("rename") === "1" || searchParams.get("rename") === "true";

    const { batchKey, jobs } = await getLatestBatchJobs(count, rename);

    return NextResponse.json({
      success: true,
      batchKey,
      jobs: jobs.map(mapJob),
    });
  } catch (e) {
    console.error("batch-jobs GET failed:", e);
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Failed to load batch jobs" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      count?: number;
      rename?: boolean;
      cleanupJobs?: unknown;
    };
    const count = Math.min(20, Math.max(1, Number(body.count) || 5));
    const rename = body.rename !== false;
    const cleanupJobs = parseCleanupJobs(body.cleanupJobs);

    if (cleanupJobs.length > 0) {
      await cleanupBatchJobs(cleanupJobs);
    }

    const { batchKey, jobs } = await getLatestBatchJobs(count, rename);

    return NextResponse.json({
      success: true,
      batchKey,
      jobs: jobs.map(mapJob),
      cleanedUp: cleanupJobs.length,
    });
  } catch (e) {
    console.error("batch-jobs POST failed:", e);
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Failed to prepare batch jobs" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as BatchJobRef;
    const batchKey = typeof body.batchKey === "string" ? body.batchKey.trim() : "";
    const profileName = typeof body.profileName === "string" ? body.profileName.trim() : "";
    const link = typeof body.link === "string" ? body.link.trim() : "";

    if (!batchKey || !profileName || !link) {
      return NextResponse.json(
        { error: "batchKey, profileName, and link are required" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const user = await db.collection(collections.users).findOne({ email: session.user.email });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const accessibleProfileIds = ((user as { accessibleProfiles?: ObjectId[] }).accessibleProfiles ??
      []) as ObjectId[];

    const result = await removeBatchJob(
      {
        batchKey,
        profileName,
        link,
        jobJsonFile: body.jobJsonFile,
        pdfRenamedTo: body.pdfRenamedTo,
      },
      {
        isAdmin: (session.user as { isAdmin?: boolean }).isAdmin,
        accessibleProfileIds: accessibleProfileIds.map((id) => id.toString()),
      }
    );

    return NextResponse.json({ success: true, ...result });
  } catch (e) {
    console.error("batch-jobs DELETE failed:", e);
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Failed to remove job" },
      { status: 500 }
    );
  }
}
